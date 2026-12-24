import { chromium, webkit, devices } from "playwright-core";
import assert from "node:assert/strict";
const type = process.argv[2] || "webkit";
const b =
  type === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ executablePath: "/usr/bin/chromium" });
try {
  const p = await b.newPage(
    devices[type === "webkit" ? "iPhone 13" : "Pixel 7"],
  );
  const errors = [];
  p.on("pageerror", (e) => {
    console.log(e.message);
    errors.push(e.message);
  });
  await p.addInitScript(() => {
    // Exercise the native share payload without invoking OS UI.
    Object.defineProperties(navigator, {
      canShare: { value: ({ files }) => files.length === 1 },
      share: {
        value: async ({ files }) => {
          window.shared = files[0];
        },
      },
    });
  });
  await p.goto("http://localhost:8811/enhance/");
  await p.waitForSelector("#split");
  for (const [width, height] of [
    [320, 640],
    [844, 390],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await p.context().setOffline(true);
  await p.reload();
  await p.waitForSelector("#split");
  await p.context().setOffline(false);
  console.log("layout and offline ok");
  await p.evaluate(() => {
    window.createImageBitmap = undefined;
  });
  await p.setInputFiles("#file", "../../branding/studyfrog-icon-192.png");
  const ready = () =>
    p.waitForFunction(
      () => !document.querySelector("fieldset").disabled,
      null,
      { timeout: 120000 },
    );
  await ready();
  async function processMedia(mime) {
    console.log(await p.textContent("#message"));
    await p.tap("#go");
    await ready();
    assert.equal(await p.textContent("#message"), "Complete");
    await p.tap("#share");
    assert.equal(await p.evaluate(() => window.shared.type), mime);
    const size = await p.evaluate(async () => {
      const file = window.shared;
      const isPhoto = file.type.startsWith("image");
      const el = document.createElement(isPhoto ? "img" : "video");
      el.preload = "metadata";
      const loaded = new Promise((resolve, reject) => {
        el[isPhoto ? "onload" : "onloadedmetadata"] = resolve;
        el.onerror = () => reject(Error("Unreadable output"));
      });
      el.src = URL.createObjectURL(file);
      await loaded;
      URL.revokeObjectURL(el.src);
      return isPhoto ? [el.width, el.height] : [el.videoWidth, el.videoHeight];
    });
    console.log(mime, size);
    return size;
  }
  await p.selectOption("#format", { label: "JPEG" });
  assert.deepEqual(await processMedia("image/jpeg"), [384, 384]);
  const bytes = await p.evaluate(async () => {
    const photo = document.createElement("canvas");
    photo.width = 3000;
    photo.height = 4000;
    return photo.toDataURL("image/jpeg").split(",")[1];
  });
  await p.setInputFiles("#file", {
    name: "camera.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(bytes, "base64"),
  });
  await ready();
  assert(await p.isDisabled("#go"));
  await p.tap("#resize");
  await ready();
  assert(await p.isEnabled("#go"));
  assert(
    await p.evaluate(() => {
      const c = document.querySelector("#before");
      return c.width * c.height <= 4194304 && c.height > c.width;
    }),
  );
  console.log("12 MP portrait fitted");
  await p.tap("#video");
  await p.setInputFiles("#file", "/tmp/input.mp4");
  await ready();
  for (const mode of ["720", "ai"]) {
    await p.selectOption("#mode", mode);
    assert.deepEqual(
      await processMedia("video/mp4"),
      mode === "720" ? [1280, 720] : [192, 128],
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
