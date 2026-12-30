const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { chromium } = require(process.env.STUDYFORGE_PLAYWRIGHT || "playwright");

const origin = "http://127.0.0.1:3000";
const sharp = require("sharp");
const server = spawn(process.execPath, [
  require.resolve("next/dist/bin/next"), "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "3000",
], {
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1",
    IMAGE_COMFYUI_ORIGIN: "http://127.0.0.1:8188", VIDEO_LOCAL_ORIGIN: "http://127.0.0.1:8766",
    VIDEO_ENABLE_MOCK: "", VIDEO_FREE_PROXY_ORIGIN: "" },
  stdio: ["ignore", "inherit", "inherit"],
});

async function run() {
  let browser;
  try {
    for (let i = 0; i < 120; i++) {
      if (server.exitCode !== null) throw Error("Studio server exited");
      try { if ((await fetch(origin)).ok) break; } catch {}
      if (i === 119) throw Error("Studio did not start");
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    browser = await chromium.launch(process.env.STUDYFORGE_CHROME ? { executablePath: process.env.STUDYFORGE_CHROME } : {});
    const page = await browser.newPage({ viewport: { width: 412, height: 860 } });
    page.setDefaultTimeout(25_000);
    const png = await sharp({ create: { width: 80, height: 48, channels: 3, background: "#527a32" } }).png().toBuffer();
    const errors = [], jobs = [];
    page.on("pageerror", error => errors.push(error.message));
    // Stub engine readiness and job responses: UI contract, not AI inference.
    await page.route("**/api/studio/status", route => route.fulfill({ json: { image: "flux", upscale: true, resize: true, camera: true, ltx: true, compatible: false } }));
    await page.route("**/api/studio/jobs", async route => {
      const job = route.request().postDataJSON();
      jobs.push(job);
      if (job.mode === "animate" && job.engine === "camera") return route.continue();
      if (job.mode === "animate") {
        await route.fulfill({ json: { videoUrl: origin + "/sample.mp4", provider: "browser-test-stub" } });
      } else {
        await route.fulfill({ contentType: "image/png", headers: { "X-StudyForge-Seed": "42" }, body: png });
      }
    });
    await page.goto(origin);
    const modes = page.getByRole("navigation", { name: "Studio modes" });
    const preview = page.getByRole("img", { name: "Generated picture" });
    await page.getByLabel("Describe the picture").fill("A frog on a leaf");
    await page.getByRole("button", { name: "Run text to picture" }).click();
    await preview.waitFor();
    assert.equal(jobs[0].mode, "create");
    assert.equal(jobs[0].prompt, "A frog on a leaf");
    await page.getByText("Seed 42.", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Continue in Picture to picture" }).click();
    await page.getByLabel("Describe the change").fill("Make it watercolor");
    await page.getByRole("button", { name: "Run picture to picture" }).click();
    await page.waitForFunction(() => document.querySelectorAll('[aria-label="Session library"] li').length === 2);
    assert.equal(jobs[1].mode, "transform");
    assert.equal(jobs[1].prompt, "Make it watercolor");
    assert.ok(jobs[1].image);
    await page.getByRole("button", { name: "Continue in Enhance" }).click();
    await page.getByLabel("Resolution").selectOption("4");
    await page.getByRole("button", { name: "Run enhance" }).click();
    await page.waitForFunction(() => document.querySelectorAll('[aria-label="Session library"] li').length === 3);
    assert.equal(jobs[2].mode, "enhance");
    assert.equal(jobs[2].scale, 4);
    await page.getByRole("button", { name: "Continue in Picture to video" }).click();
    await page.getByLabel("Video engine").selectOption("ai");
    await page.getByLabel("Motion (optional)").fill("Leaves move gently");
    await page.getByRole("button", { name: "Run picture to video" }).click();
    await page.getByLabel("Generated video").waitFor();
    assert.equal(jobs[3].mode, "animate");
    assert.equal(jobs[3].prompt, "Leaves move gently");
    assert.equal(jobs[3].allowRemote, false);
    assert.equal(jobs[3].engine, "ai");
    assert.equal(jobs[3].durationSeconds, 30);
    assert.equal(await page.getByRole("link", { name: "Open video" }).getAttribute("href"), origin + "/sample.mp4");
    await page.getByLabel("Video engine").selectOption("camera");
    await page.getByLabel(/Length in seconds/).fill("1");
    await page.getByRole("button", { name: "Run picture to video" }).click();
    const download = page.getByRole("link", { name: "Download video" });
    await download.waitFor();
    assert.match(await download.getAttribute("href"), /^blob:/);
    assert.match(await download.getAttribute("download"), /\.mp4$/);
    assert.equal(jobs[4].engine, "camera");
    assert.equal(jobs[4].durationSeconds, 1);
    await modes.getByRole("button", { name: /Text to picture/ }).click();
    assert.equal(await modes.getByRole("button", { name: /Text to picture/ }).getAttribute("aria-pressed"), "true");
    assert.deepEqual(errors, []);
    console.log("Four Studio modes verified in browser with AI response stubs and a real FFmpeg MP4.");
  } finally {
    try { await browser?.close(); } finally { server.kill(); }
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
