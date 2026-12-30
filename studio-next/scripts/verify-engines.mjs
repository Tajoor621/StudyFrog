/** End-to-end real inference on an already running local Studio; never uses mocks. */
import assert from "node:assert/strict";
import sharp from "sharp";
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const origin = "http://127.0.0.1:3000";
const output = process.env.STUDIO_EVIDENCE_DIR ?? ".local-engines/evidence";
const headers = { Origin: origin, "X-StudyForge-Studio": "1", "Content-Type": "application/json" };
async function post(path, body) {
  const response = await fetch(origin + path, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(1_810_000) });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}: ${await response.text()}`);
  return response;
}
async function picture(body, name, width, height) {
  const response = await post("/api/studio/jobs", body);
  assert.equal(response.headers.get("content-type"), "image/png");
  const bytes = Buffer.from(await response.arrayBuffer());
  const meta = await sharp(bytes).metadata();
  assert.equal(meta.width, width);
  assert.equal(meta.height, height);
  await writeFile(join(output, name + ".png"), bytes);
  console.log(name, "verified", meta.width, "×", meta.height);
  return bytes;
}
async function checkVideo(bytes, name, width, height, seconds) {
  const path = join(output, name + ".mp4");
  await writeFile(path, bytes);
  const json = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", path], { encoding: "utf8" }));
  assert.equal(json.streams[0].codec_name, "h264");
  assert.equal(json.streams[0].width, width);
  assert.equal(json.streams[0].height, height);
  assert.ok(Math.abs(Number(json.format.duration) - seconds) < .15);
  console.log(name, "verified", width, "×", height, seconds, "seconds");
}
await mkdir(output, { recursive: true });
const status = await (await post("/api/studio/status", {})).json();
console.log("Detected engines:", status);
assert.ok(status.image, "Install and start the local image model.");
assert.ok(status.upscale, "Install and start Real-ESRGAN.");
assert.ok(status.camera, "Install FFmpeg with libx264.");
const size = status.image === "sd15" ? 512 : 768;
const created = await picture({ mode: "create", prompt: "A green tree frog on a wet leaf, detailed nature study", steps: 1, seed: 21 }, "01-created", size, size);
const transformed = await picture({ mode: "transform", prompt: "Watercolor illustration of a tree frog and leaf", image: created.toString("base64"), strength: .65, steps: 1, seed: 22 }, "02-transformed", size, size);
assert.notDeepEqual(created, transformed, "Transform must not return the input unchanged");
// Keep the genuine CPU ESRGAN smoke job small to fit modest RAM.
const small = await sharp(transformed).resize(128, 128).png().toBuffer();
await picture({ mode: "enhance", engine: "ai", scale: 2, image: small.toString("base64") }, "03-enhanced", 256, 256);
const camera = await post("/api/studio/jobs", { mode: "animate", engine: "camera", effect: "push-in", durationSeconds: 2, aspectRatio: "16:9", image: transformed.toString("base64") });
assert.equal(camera.headers.get("content-type"), "video/mp4");
await checkVideo(Buffer.from(await camera.arrayBuffer()), "04-camera", 1280, 720, 2);
if (process.argv.includes("--ltx")) {
  assert.ok(status.ltx, "LTX engine is not detected.");
  const response = await post("/api/studio/jobs", { mode: "animate", engine: "ai", durationSeconds: 30, aspectRatio: "16:9", prompt: "The frog gently blinks and the leaves sway", image: transformed.toString("base64") });
  assert.equal(response.headers.get("content-type"), "video/mp4");
  assert.equal(response.headers.get("x-studyforge-provider"), "local-studyfrog-ltx");
  await checkVideo(Buffer.from(await response.arrayBuffer()), "05-ltx", 1920, 1080, 30);
} else console.log("CUDA LTX generation not requested; use --ltx on a supported GPU.");
console.log("Real local media verification completed. Evidence:", output);
