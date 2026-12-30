import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import sharp from "sharp";

registerHooks({
  resolve(specifier, context, next) {
    return next(!String(context.parentURL).includes("/node_modules/") && /^\.{1,2}\//.test(specifier) && !/\.\w+$/.test(specifier) ? specifier + ".ts" : specifier, context);
  },
});
const { resolveImageOptions, sd15Workflow, SD15_CHECKPOINT } = await import("../lib/services/image-generation.ts");
const { probeEngines } = await import("../lib/studio/engine-status.ts");
const { canRenderCamera, renderCamera, resizePicture } = await import("../lib/studio/cpu-media.ts");
const { normalizeJob } = await import("../lib/studio/jobs.ts");
const { POST } = await import("../app/api/studio/jobs/route.ts");
const exec = promisify(execFile);
const sample = await sharp({ create: { width: 80, height: 48, channels: 3, background: "#142853" } })
  .composite([{ input: await sharp({ create: { width: 27, height: 20, channels: 3, background: "#f36b32" } }).png().toBuffer(), top: 7, left: 11 }]).png().toBuffer();

test("SD1.5 graph uses the real installed checkpoint, quality levels, seed and image conditioning", () => {
  const options = resolveImageOptions({ steps: 4, seed: 17, aspect: "4:3", source: new Uint8Array(sample), strength: .35 });
  const create = sd15Workflow("frog", options);
  assert.equal(create["1"].inputs.ckpt_name, SD15_CHECKPOINT);
  assert.equal(create["6"].class_type, "EmptyLatentImage");
  assert.equal(create["7"].inputs.steps, 24);
  assert.equal(create["7"].inputs.seed, 17);
  const transform = sd15Workflow("watercolor", options, { name: "input.png" });
  assert.equal(transform["10"].inputs.image, "input.png");
  assert.equal(transform["12"].class_type, "VAEEncode");
  assert.equal(transform["7"].inputs.denoise, .35);
  assert.deepEqual(transform["8"].inputs.vae, ["1", 2]);
});

test("model readiness checks actual ComfyUI node model lists rather than origin alone", async () => {
  const fake = async url => {
    const node = url.pathname.split("/").at(-1);
    const names = node === "CheckpointLoaderSimple" ? { ckpt_name: [[SD15_CHECKPOINT]] }
      : node === "UpscaleModelLoader" ? { model_name: ["COMBO", { options: ["RealESRGAN_x4plus.pth"], multiselect: false }] } : {};
    return Response.json({ [node]: { input: { required: names } } });
  };
  const env = { IMAGE_COMFYUI_ORIGIN: "http://127.0.0.1:8188", IMAGE_COMFYUI_PROFILE: "sd15" };
  const ready = await probeEngines(env, fake, async () => true);
  assert.deepEqual(ready, { image: "sd15", upscale: true, resize: true, camera: true, ltx: false, compatible: false });
  const down = await probeEngines(env, async () => { throw Error("offline"); }, async () => false);
  assert.equal(down.image, null);
  assert.equal(down.upscale, false);
  const refused = await probeEngines({ IMAGE_COMFYUI_ORIGIN: "https://example.com" }, async () => { throw Error("must not contact"); }, async () => false);
  assert.equal(refused.image, null);
});

test("camera and LTX options cannot be confused", () => {
  const image = sample.toString("base64");
  assert.throws(() => normalizeJob({ mode: "animate", image, engine: "ai", aspectRatio: "9:16" }), /landscape/);
  assert.throws(() => normalizeJob({ mode: "animate", image, engine: "camera", effect: "shell command" }), /camera effect/);
  assert.equal(normalizeJob({ mode: "animate", image, engine: "camera", effect: "pan-right" }).effect, "pan-right");
});

test("native Lanczos resizing produces real 2x and 4x PNGs, and rejects corrupt data", async () => {
  for (const scale of [2, 4]) {
    const output = await resizePicture(sample, scale, new AbortController().signal);
    const meta = await sharp(output).metadata();
    assert.equal(meta.format, "png");
    assert.equal(meta.width, 80 * scale);
    assert.equal(meta.height, 48 * scale);
  }
  await assert.rejects(resizePicture(new Uint8Array([0, 1]), 2, new AbortController().signal));
});

function apiRequest(body) {
  return new Request("http://localhost:3000/api/studio/jobs", {
    method: "POST",
    headers: { Origin: "http://localhost:3000", "Content-Type": "application/json", "X-StudyForge-Studio": "1" },
    body: JSON.stringify(body),
  });
}
test("real resize job returns a downloadable PNG through the new API", async () => {
  const response = await POST(apiRequest({ mode: "enhance", image: sample.toString("base64"), scale: 2, engine: "resize" }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/png");
  const meta = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  assert.equal(meta.width, 160);
  assert.equal(meta.height, 96);
});

test("real FFmpeg API job encodes 24 distinct-time frames, native portrait dimensions and 1 second duration", { skip: !(await canRenderCamera()) && process.env.CI !== "true" }, async () => {
  const response = await POST(apiRequest({ mode: "animate", image: sample.toString("base64"), engine: "camera", effect: "pan-right", aspectRatio: "9:16", durationSeconds: 1 }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "video/mp4");
  assert.match(response.headers.get("x-studyforge-provider"), /FFmpeg/);
  const folder = await mkdtemp(join(tmpdir(), "studyfrog-test-"));
  try {
    const path = join(folder, "video.mp4");
    await writeFile(path, Buffer.from(await response.arrayBuffer()));
    const { stdout } = await exec("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", path]);
    const result = JSON.parse(stdout);
    assert.equal(result.streams[0].codec_name, "h264");
    assert.equal(result.streams[0].width, 720);
    assert.equal(result.streams[0].height, 1280);
    assert.equal(Number(result.streams[0].nb_frames), 24);
    assert.equal(Number(result.format.duration), 1);
    const frames = await exec("ffmpeg", ["-v", "error", "-i", path, "-f", "framemd5", "-"]);
    const hashes = frames.stdout.split("\n").filter(line => /^\d/.test(line)).map(line => line.split(",").at(-1).trim());
    assert.ok(new Set(hashes).size > 1, "The camera moved; output is not repeated still frames");
  } finally { await rm(folder, { recursive: true, force: true }); }
});

test("aborted camera job is refused", async () => {
  const controller = new AbortController(); controller.abort();
  await assert.rejects(renderCamera(sample, "1:1", 1, "push-in", controller.signal), { name: "AbortError" });
});

test("LTX MP4 result fetch accepts only the known loopback result and real MP4 signature", async () => {
  const { readLocalVideo } = await import("../lib/studio/dispatch.ts");
  const env = { VIDEO_LOCAL_ORIGIN: "http://127.0.0.1:8766" };
  const signal = new AbortController().signal;
  const bytes = Buffer.from([0,0,0,20,102,116,121,112,105,115,111,109,0,0,0,0,0,0,0,0]);
  const fetcher = async () => new Response(bytes, { headers: { "Content-Type": "video/mp4" } });
  const path = "/engine/results/" + "a".repeat(32);
  assert.deepEqual(Buffer.from(await readLocalVideo(env.VIDEO_LOCAL_ORIGIN + path, env, signal, fetcher)), bytes);
  await assert.rejects(readLocalVideo("https://example.com" + path, env, signal, fetcher));
  await assert.rejects(readLocalVideo(env.VIDEO_LOCAL_ORIGIN + "/engine/health", env, signal, fetcher));
});

test("ComfyUI cancel never clears the whole queue or sends a global interrupt", async () => {
  const { cancelComfyJob } = await import("../lib/studio/comfy-cancel.ts");
  const id = "d088a3c5-6ad6-4bc7-9d54-5035ea922a25";
  const calls = [];
  const fetcher = async (url, init) => { calls.push([url.pathname, JSON.parse(init.body)]); return new Response(""); };
  await cancelComfyJob(new URL("http://127.0.0.1:8188"), id, fetcher, false);
  assert.deepEqual(calls, [["/queue", { delete: [id] }]]);
  calls.length = 0;
  await cancelComfyJob(new URL("http://127.0.0.1:8188"), id, fetcher, true);
  assert.deepEqual(calls, [["/queue", { delete: [id] }], ["/interrupt", { prompt_id: id }]]);
});
