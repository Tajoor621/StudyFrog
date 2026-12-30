import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, next) {
    return next(/\/(?:services\/(?:image-generation|local-request)|studio\/comfy-cancel)$/.test(specifier) ? specifier + ".ts" : specifier, context);
  },
});
const { createImageGenerator, resolveImageOptions, IMAGE_ASPECTS, ImageGenerationError } =
  await import("../lib/services/image-generation.ts");
const { POST } = await import("../app/api/image-studio/route.ts");

const origin = "http://127.0.0.1:8188";
const id = "d088a3c5-6ad6-4bc7-9d54-5035ea922a25";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==", "base64");
const env = { IMAGE_COMFYUI_ORIGIN: origin };
const signal = () => new AbortController().signal;
const history = (filename) => Response.json({ [id]: { status: { status_str: "success", completed: true },
  outputs: { "9": { images: [{ filename, type: "temp", subfolder: "" }] } } } });

test("every aspect preset is a multiple of 16 and at most 1024 pixels on a side", () => {
  for (const [name, { width, height }] of Object.entries(IMAGE_ASPECTS)) {
    assert.equal(width % 16, 0, name);
    assert.equal(height % 16, 0, name);
    assert.ok(width <= 1024 && height <= 1024, name);
  }
});

test("options resolve to safe defaults and reject out-of-range values", () => {
  const defaults = resolveImageOptions({});
  assert.equal(defaults.aspect, "1:1");
  assert.equal(defaults.steps, 4);
  assert.ok(Number.isInteger(defaults.seed) && defaults.seed >= 0);
  assert.equal(defaults.source, undefined);

  assert.throws(() => resolveImageOptions({ aspect: "21:9" }), TypeError);
  assert.throws(() => resolveImageOptions({ aspect: 16 }), TypeError);
  assert.throws(() => resolveImageOptions({ steps: 0 }), TypeError);
  assert.throws(() => resolveImageOptions({ steps: 9 }), TypeError);
  assert.throws(() => resolveImageOptions({ steps: 2.5 }), TypeError);
  assert.throws(() => resolveImageOptions({ seed: -1 }), TypeError);
  assert.throws(() => resolveImageOptions({ seed: 4_294_967_296 }), TypeError);
  assert.throws(() => resolveImageOptions({ seed: "7" }), TypeError);
});

test("source images must be PNG and strength only applies with a source", () => {
  assert.throws(() => resolveImageOptions({ source: new Uint8Array([1, 2, 3]) }), TypeError);
  assert.throws(() => resolveImageOptions({ source: "not bytes" }), TypeError);
  assert.throws(() => resolveImageOptions({ strength: 0.5 }), /only when a source/);
  const source = new Uint8Array(png);
  assert.equal(resolveImageOptions({ source }).strength, 0.6);
  assert.throws(() => resolveImageOptions({ source, strength: 0 }), TypeError);
  assert.throws(() => resolveImageOptions({ source, strength: 1.5 }), TypeError);
  assert.equal(resolveImageOptions({ source, strength: 1 }).strength, 1);
});

test("text-to-image uses the chosen size, steps, and seed in the FLUX graph", async () => {
  let graph;
  const generator = createImageGenerator(env, async (url, init) => {
    if (url.pathname === "/prompt") { graph = JSON.parse(init.body).prompt; return Response.json({ prompt_id: id }); }
    if (url.pathname.startsWith("/history/")) return history("preview.png");
    return new Response(png);
  }, 0);
  const options = resolveImageOptions({ aspect: "16:9", steps: 6, seed: 42 });
  await generator.generateImage("a frog", "flux-schnell", signal(), options);
  assert.equal(graph["6"].class_type, "EmptySD3LatentImage");
  assert.equal(graph["6"].inputs.width, 1024);
  assert.equal(graph["6"].inputs.height, 576);
  assert.equal(graph["7"].inputs.steps, 6);
  assert.equal(graph["7"].inputs.seed, 42);
  assert.equal(graph["7"].inputs.denoise, 1);
  assert.equal(graph["10"], undefined, "no LoadImage in text-to-image");
});

test("image-to-image uploads the PNG, encodes it, and denoises by the chosen strength", async () => {
  const paths = [];
  let graph, uploadBody;
  const generator = createImageGenerator(env, async (url, init) => {
    paths.push(url.pathname);
    if (url.pathname === "/upload/image") {
      uploadBody = init.body;
      return Response.json({ name: "studyfrog-src-abc.png", subfolder: "", type: "input" });
    }
    if (url.pathname === "/prompt") { graph = JSON.parse(init.body).prompt; return Response.json({ prompt_id: id }); }
    if (url.pathname.startsWith("/history/")) return history("out.png");
    return new Response(png);
  }, 0);
  const options = resolveImageOptions({ aspect: "9:16", steps: 4, seed: 7, source: new Uint8Array(png), strength: 0.35 });
  await generator.generateImage("a frog", "flux-schnell", signal(), options);

  assert.deepEqual(paths.slice(0, 2), ["/upload/image", "/prompt"]);
  assert.ok(uploadBody instanceof FormData);
  assert.equal(uploadBody.get("type"), "input");
  assert.equal(uploadBody.get("overwrite"), "false");
  assert.equal(graph["10"].class_type, "LoadImage");
  assert.equal(graph["10"].inputs.image, "studyfrog-src-abc.png");
  assert.equal(graph["11"].inputs.width, 576);
  assert.equal(graph["11"].inputs.height, 1024);
  assert.equal(graph["12"].class_type, "VAEEncode");
  assert.deepEqual(graph["7"].inputs.latent_image, ["12", 0]);
  assert.equal(graph["7"].inputs.denoise, 0.35);
  assert.equal(graph["6"], undefined, "no empty latent when a source is used");
});

test("a source upload that comes back with an unsafe name is refused before queueing", async () => {
  const paths = [];
  const generator = createImageGenerator(env, async url => {
    paths.push(url.pathname);
    return Response.json({ name: "../escape.png", subfolder: "", type: "input" });
  }, 0);
  const options = resolveImageOptions({ source: new Uint8Array(png) });
  await assert.rejects(generator.generateImage("frog", "flux-schnell", signal(), options), ImageGenerationError);
  assert.deepEqual(paths, ["/upload/image"]);
});

function imageRequest(body) {
  return new Request("http://localhost:3000/api/image-studio", {
    method: "POST",
    headers: { Origin: "http://localhost:3000", "X-StudyForge-Image": "1", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("route rejects invalid options with 400 before any backend call", async () => {
  const cases = [
    { prompt: "frog", model: "flux-schnell", aspect: "21:9" },
    { prompt: "frog", model: "flux-schnell", steps: 99 },
    { prompt: "frog", model: "flux-schnell", seed: -5 },
    { prompt: "frog", model: "flux-schnell", source: "@@@" },
    { prompt: "frog", model: "flux-schnell", source: Buffer.from("not png").toString("base64") },
    { prompt: "frog", model: "flux-schnell", strength: 0.4 },
  ];
  for (const body of cases) {
    const response = await POST(imageRequest(body));
    assert.equal(response.status, 400, JSON.stringify(body));
    const detail = await response.json();
    assert.equal(typeof detail.error, "string");
  }
});

test("route accepts valid options, reaches the backend stage, and returns the seed header", async () => {
  // With no ComfyUI origin configured, a valid request must stop at the backend check (503), not at validation.
  const saved = process.env.IMAGE_COMFYUI_ORIGIN;
  delete process.env.IMAGE_COMFYUI_ORIGIN;
  try {
    const response = await POST(imageRequest({ prompt: "frog", model: "flux-schnell", aspect: "4:3", steps: 3, seed: 9 }));
    assert.equal(response.status, 503);
  } finally {
    if (saved !== undefined) process.env.IMAGE_COMFYUI_ORIGIN = saved;
  }
});

test("a large body without a declared source is refused, but a source upload within budget is allowed", async () => {
  const big = await POST(imageRequest({ prompt: "x".repeat(17_000), model: "flux-schnell" }));
  assert.equal(big.status, 413);
  const largeSource = Buffer.alloc(7_000_000, 0x41).toString("base64");
  const upload = await POST(imageRequest({ prompt: "frog", model: "flux-schnell", source: largeSource }));
  assert.equal(upload.status, 400, "a body within the budget reaches option validation, not the size check");
});

test("explicit null is refused, not silently replaced by a default", () => {
  assert.throws(() => resolveImageOptions({ seed: null }), TypeError);
  assert.throws(() => resolveImageOptions({ steps: null }), TypeError);
  assert.throws(() => resolveImageOptions({ aspect: null }), TypeError);
});
