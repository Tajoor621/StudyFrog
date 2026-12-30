/** Genuine local, non-generative media processing. No model, fixture, key, or remote service. */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import type { CameraEffect, VideoAspect } from "./jobs";
import type { EnhanceScale } from "./enhance";

const exec = promisify(execFile);
const MAX_PIXELS = 16_000_000;
const MAX_VIDEO_BYTES = 100_000_000;
const dimensions = { "16:9": [1280, 720], "9:16": [720, 1280], "1:1": [720, 720] } as const;

export async function canRenderCamera(): Promise<boolean> {
  try {
    const { stdout } = await exec("ffmpeg", ["-hide_banner", "-encoders"], { timeout: 3000, maxBuffer: 1_000_000, windowsHide: true });
    return /\blibx264\b/.test(stdout);
  } catch { return false; }
}

export async function resizePicture(source: Uint8Array, scale: EnhanceScale, signal: AbortSignal): Promise<Uint8Array> {
  signal.throwIfAborted();
  const image = sharp(source, { limitInputPixels: MAX_PIXELS, failOn: "error" });
  const info = await image.metadata();
  if (info.format !== "png" || !info.width || !info.height || info.width * info.height * scale * scale > MAX_PIXELS) {
    throw new TypeError("Choose a smaller PNG (maximum 16 megapixels after scaling).");
  }
  const result = await image.resize(info.width * scale, info.height * scale, { kernel: "lanczos3" }).png().toBuffer();
  signal.throwIfAborted();
  if (result.length > 40_000_000) throw new TypeError("Enhanced image exceeds the 40 MB limit.");
  return new Uint8Array(result);
}

export async function renderCamera(source: Uint8Array, aspect: VideoAspect, seconds: number, effect: CameraEffect, signal: AbortSignal): Promise<Uint8Array> {
  signal.throwIfAborted();
  if (!Object.hasOwn(dimensions, aspect) || !Number.isInteger(seconds) || seconds < 1 || seconds > 30) throw new TypeError("Invalid camera video settings.");
  const [width, height] = dimensions[aspect];
  const count = seconds * 24;
  const effects: Record<CameraEffect, [string, string]> = {
    "push-in": [`1+0.18*on/${count - 1}`, "iw/2-iw/zoom/2"],
    "pull-back": [`1.18-0.18*on/${count - 1}`, "iw/2-iw/zoom/2"],
    "pan-left": ["1.18", `(iw-iw/zoom)*(1-on/${count-1})`],
    "pan-right": ["1.18", `(iw-iw/zoom)*on/${count-1}`],
  };
  if (!Object.hasOwn(effects, effect)) throw new TypeError("Invalid camera effect.");
  const [zoom, x] = effects[effect];
  const folder = await mkdtemp(join(tmpdir(), "studyfrog-camera-"));
  try {
    const input = join(folder, "source.png"), output = join(folder, "result.mp4");
    // Decode and re-encode once: rejects malformed PNGs and caps decompression before FFmpeg.
    const image = sharp(source, { limitInputPixels: MAX_PIXELS, failOn: "error" });
    const info = await image.metadata();
    if (info.format !== "png") throw new TypeError("Choose a valid PNG.");
    // Supersampled source allows smooth subpixel pan without changing the depicted subject.
    await writeFile(input, await image.resize(width * 2, height * 2, { fit: "cover" }).flatten({ background: "#111111" }).png().toBuffer());
    await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", input,
      "-vf", `zoompan=z='${zoom}':x='${x}':y='ih/2-ih/zoom/2':d=${count}:s=${width}x${height}:fps=24`,
      "-frames:v", String(count), "-an", "-c:v", "libx264", "-threads", "2", "-preset", "veryfast",
      "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-fs", String(MAX_VIDEO_BYTES), output],
      { signal, timeout: 180_000, maxBuffer: 128_000, windowsHide: true });
    signal.throwIfAborted();
    const size = (await stat(output)).size;
    if (size < 100 || size >= MAX_VIDEO_BYTES) throw new Error("Invalid video output");
    return new Uint8Array(await readFile(output));
  } finally { await rm(folder, { recursive: true, force: true }); }
}
