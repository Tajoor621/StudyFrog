import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, next) {
    const local = /^\.{1,2}\//.test(specifier) && !/\.\w+$/.test(specifier);
    return next(local ? specifier + ".ts" : specifier, context);
  },
});
const { normalizeJob, decodeBase64 } = await import("../lib/studio/jobs.ts");

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==", "base64").toString("base64");
const notPng = Buffer.from("GIF89a").toString("base64");

test("text to picture needs a prompt and refuses an input picture", () => {
  const job = normalizeJob({ mode: "create", prompt: "  a frog  ", aspect: "16:9", steps: 5, seed: 3 });
  assert.deepEqual(job, { mode: "create", prompt: "a frog", aspect: "16:9", steps: 5, seed: 3 });
  assert.throws(() => normalizeJob({ mode: "create", prompt: "  " }), /Describe/);
  assert.throws(() => normalizeJob({ mode: "create", prompt: "x".repeat(2001) }), /2,000/);
  assert.throws(() => normalizeJob({ mode: "create", prompt: "frog", image: png }), /Picture to picture/);
});

test("picture to picture requires a PNG and a prompt, and carries strength", () => {
  const job = normalizeJob({ mode: "transform", prompt: "watercolour", image: png, strength: 0.3 });
  assert.equal(job.mode, "transform");
  assert.equal(job.strength, 0.3);
  assert.equal(job.source.length > 24, true);
  assert.throws(() => normalizeJob({ mode: "transform", prompt: "x", image: notPng }), /PNG/);
  assert.throws(() => normalizeJob({ mode: "transform", prompt: "x" }), /PNG/);
  assert.throws(() => normalizeJob({ mode: "transform", image: png }), /Describe/);
});

test("picture to video works with a picture alone, using a default motion prompt", () => {
  const job = normalizeJob({ mode: "animate", image: png });
  assert.equal(job.mode, "animate");
  assert.match(job.prompt, /natural motion/);
  assert.equal(job.aspectRatio, "16:9");
  assert.equal(job.allowRemote, false);
  const custom = normalizeJob({ mode: "animate", image: png, prompt: "wind in the grass", aspectRatio: "9:16", durationSeconds: 30, allowRemote: true });
  assert.equal(custom.prompt, "wind in the grass");
  assert.equal(custom.durationSeconds, 30);
  assert.equal(custom.allowRemote, true);
});

test("picture to video refuses unsupported shapes, durations, and consent values", () => {
  assert.throws(() => normalizeJob({ mode: "animate", image: png, aspectRatio: "21:9" }), /video shape/);
  assert.throws(() => normalizeJob({ mode: "animate", image: png, durationSeconds: 0 }), /1 to 30/);
  assert.throws(() => normalizeJob({ mode: "animate", image: png, durationSeconds: 2.5 }), /1 to 30/);
  assert.throws(() => normalizeJob({ mode: "animate", image: png, allowRemote: "yes" }), /true or false/);
  assert.throws(() => normalizeJob({ mode: "animate" }), /PNG/);
});

test("enhance takes a PNG and only 2x or 4x", () => {
  assert.deepEqual(normalizeJob({ mode: "enhance", image: png }), { mode: "enhance", image: normalizeJob({ mode: "enhance", image: png }).image, scale: 2 });
  assert.equal(normalizeJob({ mode: "enhance", image: png, scale: 4 }).scale, 4);
  assert.throws(() => normalizeJob({ mode: "enhance", image: png, scale: 3 }), /2x or 4x/);
  assert.throws(() => normalizeJob({ mode: "enhance", image: notPng }), /PNG/);
});

test("unknown or missing modes are refused with a plain-language message", () => {
  assert.throws(() => normalizeJob({ mode: "upscale-everything" }), /Choose Text to picture/);
  assert.throws(() => normalizeJob({}), /Choose Text to picture/);
  assert.throws(() => normalizeJob(null), /studio job/);
  assert.throws(() => normalizeJob([]), /studio job/);
});

test("base64 decoding is strict about characters, padding, and size", () => {
  assert.throws(() => decodeBase64("not base64!", 100), TypeError);
  assert.throws(() => decodeBase64("QUJD=", 100), TypeError);
  assert.throws(() => decodeBase64("QUJDRA", 100), TypeError);
  assert.throws(() => decodeBase64("A".repeat(400), 100), TypeError);
  assert.deepEqual(Buffer.from(decodeBase64("QUJD", 100)), Buffer.from("ABC"));
});
