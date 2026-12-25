import { decodeImage } from "./media.js";
import { FFmpeg } from "./ffmpeg/index.js";
export async function render(file, video, mode, status) {
  const ff = new FFmpeg(),
    url = (name) => new URL("./core/ffmpeg-core." + name, import.meta.url).href;
  const exec = async (...args) => {
    if (await ff.exec(args))
      throw Error("FFmpeg failed. Try a shorter H.264 clip.");
  };
  const encode = [
    "-map",
    "0:v:0",
    "-c:v",
    "libx264",
    "-threads",
    "1",
    "-preset",
    "ultrafast",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-movflags",
    "+faststart",
    "out.mp4",
  ];
  let engine;
  try {
    status("Loading FFmpeg…", 0);
    await ff.load({ coreURL: url("js"), wasmURL: url("wasm") });
    await ff.writeFile("source", new Uint8Array(await file.arrayBuffer()));
    if (mode === "ai") {
      const portrait = video.videoWidth < video.videoHeight;
      const w = portrait ? 480 : 640,
        h = portrait ? 640 : 480;
      const seconds = Math.min(3, video.duration),
        fps = 12;
      status("Extracting frames…", 0);
      await exec(
        "-i",
        "source",
        "-t",
        String(seconds),
        "-vf",
        `fps=${fps},scale=w='min(iw,${w})':h='min(ih,${h})':force_original_aspect_ratio=decrease:force_divisible_by=2`,
        "f%d.png",
      );
      const frames = (await ff.listDir("/")).filter((f) =>
        /^f\d+.png$/.test(f.name),
      );
      if (!frames.length) throw Error("Clip too short");
      engine = await (await import("./ai-photo.js")).session("slim2", status);
      for (let i = 1; i <= frames.length; i++) {
        const name = "f" + i + ".png";
        const image = await decodeImage(
          new Blob([await ff.readFile(name)], { type: "image/png" }),
        );
        const result = await engine.run(image, (msg, t) =>
          status(
            "Frame " + i + "/" + frames.length + " · " + msg,
            (i - 1 + t) / frames.length,
          ),
        );
        image.close();
        const png = await new Promise((resolve) => result.toBlob(resolve));
        await ff.writeFile(name, new Uint8Array(await png.arrayBuffer()));
        result.width = 0;
      }
      await engine.dispose();
      engine = null;
      status("Encoding MP4…", 0.98);
      await exec(
        "-framerate",
        String(fps),
        "-i",
        "f%d.png",
        "-i",
        "source",
        "-map",
        "1:a:0?",
        "-t",
        String(frames.length / fps),
        ...encode,
      );
    } else {
      const [w, h] =
        video.videoWidth >= video.videoHeight
          ? [(mode * 16) / 9, +mode]
          : [+mode, (mode * 16) / 9];
      status("Cleaning video…", 0);
      ff.on("progress", ({ progress }) => status("Cleaning video…", progress));
      await exec(
        "-i",
        "source",
        "-map",
        "0:a:0?",
        "-vf",
        "hqdn3d=3:2:4:3,eq=contrast=1.04:gamma=1.03,scale=" +
          w +
          ":" +
          h +
          ":force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,unsharp=5:5:0.8:3:3:0,pad=" +
          w +
          ":" +
          h +
          ":(ow-iw)/2:(oh-ih)/2",
        ...encode,
      );
    }
    return new Blob([await ff.readFile("out.mp4")], { type: "video/mp4" });
  } finally {
    ff.terminate();
    await engine?.dispose();
  }
}
