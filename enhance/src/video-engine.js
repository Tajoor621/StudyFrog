import { decodeImage } from "./media.js";
import { FFmpeg } from "./ffmpeg/index.js";
export async function render(
  file,
  video,
  mode,
  status,
  { start, end, mute, speed, turn },
) {
  if (
    start < 0 ||
    start >= video.duration ||
    (end !== null && (end <= start || end > video.duration + 0.05))
  )
    throw Error("Check your start and end times.");
  const seek = ["-ss", String(start)];

  const audio = (index) =>
    mute ? ["-an"] : ["-map", index + ":a:0?", "-af", "atempo=" + speed];
  const timing = "setpts=(PTS-STARTPTS)/" + speed;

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
      const portrait =
        video.videoWidth < video.videoHeight !== turn.startsWith("transpose");
      const w = portrait ? 480 : 640,
        h = portrait ? 640 : 480;
      const seconds = Math.min(3, (end ?? video.duration) - start),
        fps = 12;
      status("Extracting frames…", 0);
      await exec(
        ...seek,
        "-i",
        "source",
        "-t",
        String(seconds),
        "-vf",
        `fps=${fps},${turn}scale=w='min(iw,${w})':h='min(ih,${h})':force_original_aspect_ratio=decrease:force_divisible_by=2`,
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
        String(fps * speed),
        "-i",
        "f%d.png",
        ...seek,
        "-i",
        "source",
        ...audio(1),
        "-t",
        String(frames.length / (fps * speed)),
        ...encode,
      );
    } else {
      const [w, h] =
        video.videoWidth >= video.videoHeight !== turn.startsWith("transpose")
          ? [(mode * 16) / 9, +mode]
          : [+mode, (mode * 16) / 9];
      status("Cleaning video…", 0);
      ff.on("progress", ({ progress }) => status("Cleaning video…", progress));
      await exec(
        ...seek,
        "-i",
        "source",
        ...audio(0),
        "-vf",
        turn +
          timing +
          ",hqdn3d=3:2:4:3,eq=contrast=1.04:gamma=1.03,scale=" +
          w +
          ":" +
          h +
          ":force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,unsharp=5:5:0.8:3:3:0,pad=" +
          w +
          ":" +
          h +
          ":(ow-iw)/2:(oh-ih)/2,setsar=1",
        ...(end === null ? [] : ["-t", String((end - start) / speed)]),
        ...encode,
      );
    }
    return new Blob([await ff.readFile("out.mp4")], { type: "video/mp4" });
  } finally {
    ff.terminate();
    await engine?.dispose();
  }
}

// Normalize story clips before concatenation. Each segment has identical
// frame rate, sample aspect, codec and pixel format.
export async function storyMovie(files, report, signal) {
  const ff = new FFmpeg();
  const url = (ext) =>
    new URL("./core/ffmpeg-core." + ext, import.meta.url).href;
  const abort = () => ff.terminate();
  signal.addEventListener("abort", abort);
  try {
    if (signal.aborted) throw Error("Export cancelled");
    await ff.load({ coreURL: url("js"), wasmURL: url("wasm") });
    const lines = [];
    for (const [i, file] of files.entries()) {
      report("Rendering story " + (i + 1) + " / " + files.length);
      const photo = file.type.startsWith("image");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (signal.aborted) throw Error("Export cancelled");
      await ff.writeFile("input", bytes);
      const name = "part" + i + ".mp4";
      const effect =
        "scale=720:1280:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24";
      const code = await ff.exec([
        ...(photo ? ["-loop", "1", "-framerate", "24"] : []),
        "-i",
        "input",
        "-t",
        photo ? "4" : "10",
        "-an",
        "-vf",
        effect,
        "-c:v",
        "libx264",
        "-threads",
        "1",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv420p",
        name,
      ]);
      if (code)
        throw Error(
          "Cannot encode item " + (i + 1) + ". Try a PNG, JPEG or MP4.",
        );
      lines.push("file '" + name + "'");
      await ff.deleteFile("input");
    }
    report("Joining clips…");
    await ff.writeFile(
      "story.txt",
      new TextEncoder().encode(lines.join("\n") + "\n"),
    );
    if (
      await ff.exec([
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        "story.txt",
        "-c",
        "copy",
        "-movflags",
        "+faststart",
        "story.mp4",
      ])
    )
      throw Error("Could not join the story.");
    return new Blob([await ff.readFile("story.mp4")], { type: "video/mp4" });
  } finally {
    signal.removeEventListener("abort", abort);
    ff.terminate();
  }
}
