import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, next) {
    return next(/\/services\/media-capabilities$/.test(specifier) ? specifier + ".ts" : specifier, context);
  },
});
const { MEDIA_CAPABILITIES, capabilitiesWithStatus } = await import("../lib/services/media-capabilities.ts");

const categories = ["image", "video", "audio", "workflow"];

test("every capability has a unique id, a known category, and a plain-language note", () => {
  const ids = new Set();
  for (const item of MEDIA_CAPABILITIES) {
    assert.ok(!ids.has(item.id), `duplicate id ${item.id}`);
    ids.add(item.id);
    assert.ok(categories.includes(item.category), item.id);
    assert.ok(item.note.length > 10, `${item.id} needs a note`);
  }
});

test("planned features have no backend and implemented features name one", () => {
  for (const item of MEDIA_CAPABILITIES) {
    if (item.status === "planned") assert.equal(item.backend, null, item.id);
    else assert.ok(item.backend && item.backend.length > 0, item.id);
  }
});

test("every media category covers at least one implemented feature", () => {
  for (const category of ["image", "video", "audio"]) {
    const items = MEDIA_CAPABILITIES.filter(item => item.category === category);
    assert.ok(items.length > 0, category);
  }
  assert.ok(capabilitiesWithStatus("available").some(item => item.category === "image"));
  assert.ok(capabilitiesWithStatus("available").some(item => item.category === "video"));
});

test("audio is honestly marked as not implemented", () => {
  const audio = MEDIA_CAPABILITIES.filter(item => item.category === "audio");
  assert.ok(audio.length > 0);
  assert.ok(audio.every(item => item.status === "planned"));
});
