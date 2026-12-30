import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, next) {
    const local = !String(context.parentURL).includes("/node_modules/") && /^\.{1,2}\//.test(specifier) && !/\.\w+$/.test(specifier);
    return next(local ? specifier + ".ts" : specifier, context);
  },
});
const { enhanceImage, upscaleGraph } = await import("../lib/studio/enhance.ts");
const { availability, runJob } = await import("../lib/studio/dispatch.ts");
const { normalizeJob } = await import("../lib/studio/jobs.ts");
const { POST } = await import("../app/api/studio/jobs/route.ts");

const origin = "http://127.0.0.1:8188";
const id = "d088a3c5-6ad6-4bc7-9d54-5035ea922a25";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==", "base64");
const signal = () => new AbortController().signal;
const env = { IMAGE_COMFYUI_ORIGIN: origin };

test("availability reports only modes whose backend is configured", () => {
  assert.deepEqual(availability({}), { create: false, transform: false, enhance: false, animate: false });
  assert.deepEqual(availability(env), { create: true, transform: true, enhance: true, animate: false });
  assert.equal(availability({ VIDEO_LOCAL_ORIGIN: "http://127.0.0.1:9000" }).animate, true);
  assert.equal(availability({ IMAGE_COMFYUI_ORIGIN: "https://example.com" }).enhance, false, "non-loopback is refused");
});

test("upscale graph uses an ESRGAN loader and scales 2x down from the 4x model output", () => {
  const graph = upscaleGraph("in.png", 2, "RealESRGAN_x4plus.pth");
  assert.equal(graph["2"].class_type, "UpscaleModelLoader");
  assert.equal(graph["2"].inputs.model_name, "RealESRGAN_x4plus.pth");
  assert.equal(graph["3"].class_type, "ImageUpscaleWithModel");
  assert.equal(graph["4"].inputs.scale_by, 0.5);
  assert.equal(upscaleGraph("in.png", 4, "m.pth")["4"].inputs.scale_by, 1);
});

test("enhance uploads the picture, queues the upscale graph, and returns the output PNG", async () => {
  const paths = [];
  let graph;
  const fakeComfy = async (url, init) => {
    paths.push(url.pathname);
    if (url.pathname === "/upload/image") return Response.json({ name: "studyfrog-src-x.png", subfolder: "", type: "input" });
    if (url.pathname === "/prompt") { graph = JSON.parse(init.body).prompt; return Response.json({ prompt_id: id }); }
    if (url.pathname.startsWith("/history/")) return Response.json({ [id]: { status: { status_str: "success", completed: true },
      outputs: { "5": { images: [{ filename: "up.png", type: "temp", subfolder: "" }] } } } });
    return new Response(png);
  };
  const bytes = await enhanceImage({ env, source: new Uint8Array(png), scale: 4, signal: signal(), request: fakeComfy, pollMs: 0 });
  assert.deepEqual(paths.slice(0, 2), ["/upload/image", "/prompt"]);
  assert.equal(graph["1"].inputs.image, "studyfrog-src-x.png");
  assert.equal(graph["5"].class_type, "PreviewImage");
  assert.equal(bytes.length, png.length);
});

test("enhance refuses a model file name that is not a plain model file", async () => {
  await assert.rejects(enhanceImage({ env: { ...env, ENHANCE_UPSCALE_MODEL: "../../evil.pth" },
    source: new Uint8Array(png), scale: 2, signal: signal(), request: async () => { throw new Error("must not call"); } }),
    /Configure|unconfigured|local engine/i);
});

test("runJob routes each mode to its runner and keeps the seed for pictures", async () => {
  const calls = [];
  const runners = {
    picture: async job => { calls.push(["picture", job.mode]); return new Uint8Array([1]); },
    enhance: async job => { calls.push(["enhance", job.scale]); return new Uint8Array([2]); },
    animate: async job => { calls.push(["animate", job.aspectRatio]); return { videoUrl: "https://example.com/v.mp4", provider: "local" }; },
  };
  const create = await runJob(normalizeJob({ mode: "create", prompt: "frog", seed: 11 }), env, runners, signal());
  assert.deepEqual(create, { kind: "picture", bytes: new Uint8Array([1]), seed: 11 });
  const enhance = await runJob(normalizeJob({ mode: "enhance", image: png.toString("base64"), scale: 4 }), env, runners, signal());
  assert.equal(enhance.kind, "picture");
  assert.equal(enhance.seed, undefined);
  const video = await runJob(normalizeJob({ mode: "animate", image: png.toString("base64"), aspectRatio: "9:16" }), env, runners, signal());
  assert.deepEqual(video, { kind: "video", videoUrl: "https://example.com/v.mp4", provider: "local" });
  assert.deepEqual(calls, [["picture", "create"], ["enhance", 4], ["animate", "9:16"]]);
});

function jobRequest(body, headers = {}) {
  return new Request("http://localhost:3000/api/studio/jobs", {
    method: "POST",
    headers: { Origin: "http://localhost:3000", "X-StudyForge-Studio": "1", "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("route refuses requests without the local studio marker", async () => {
  const response = await POST(new Request("http://localhost:3000/api/studio/jobs", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
  }));
  assert.ok([401, 403].includes(response.status));
});

test("route refuses non-JSON and malformed jobs before any engine is contacted", async () => {
  const saved = { ...process.env };
  delete process.env.IMAGE_COMFYUI_ORIGIN;
  delete process.env.VIDEO_LOCAL_ORIGIN;
  try {
    const wrongType = await POST(jobRequest("{}", { "Content-Type": "text/plain" }));
    assert.equal(wrongType.status, 415);
    const badMode = await POST(jobRequest({ mode: "nope" }));
    assert.equal(badMode.status, 400);
    const badJson = await POST(jobRequest("{not json"));
    assert.equal(badJson.status, 400);
    const badScale = await POST(jobRequest({ mode: "enhance", image: png.toString("base64"), scale: 3 }));
    assert.equal(badScale.status, 400);
  } finally {
    process.env = saved;
  }
});

test("route reports unconfigured engines as 503 with a setup message, not a crash", async () => {
  const saved = { ...process.env };
  delete process.env.IMAGE_COMFYUI_ORIGIN;
  delete process.env.VIDEO_LOCAL_ORIGIN;
  delete process.env.VIDEO_FREE_PROXY_ORIGIN;
  delete process.env.VIDEO_ENABLE_MOCK;
  try {
    const create = await POST(jobRequest({ mode: "create", prompt: "frog" }));
    assert.equal(create.status, 503);
    assert.match((await create.json()).error, /IMAGE_COMFYUI_ORIGIN/);
    const animate = await POST(jobRequest({ mode: "animate", image: png.toString("base64") }));
    assert.equal(animate.status, 503);
  } finally {
    process.env = saved;
  }
});
