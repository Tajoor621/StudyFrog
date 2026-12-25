import { chromium, webkit, devices } from "playwright-core";
import assert from "node:assert/strict";
const browser = process.env.WEBKIT
  ? await webkit.launch()
  : await chromium.launch({
      executablePath: "/usr/bin/chromium",
      args: [
        "--allow-loopback-in-peer-connection",
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
      ],
    });
const errors = [];
async function page() {
  const p = await browser.newPage(devices["Pixel 7"]);
  p.setDefaultTimeout(14000);
  p.on("pageerror", (e) => {
    console.log(e);
    errors.push(e.message);
  });
  p.on("response", (r) => {
    if (r.status() >= 400) console.log(r.url(), r.status());
  });
  await p.goto("http://localhost:8811/enhance/");
  await p.waitForSelector("#split");
  return p;
}
const p = await page();
const click = (id) => p.click("#" + id);
const ready = async () => {
  await p.waitForSelector("#studio", { state: "hidden" });
  await p.waitForSelector("#go:enabled");
};
async function run() {
  if (!process.env.PEER_ONLY) {
    await p.screenshot({ path: "/tmp/stscreen.png" });
    await click("toolGenerate");
    await click("create");
    await ready();
    assert.equal(await p.textContent("#size"), "768 × 768");
    console.log("generated");
    await p.locator("#before").screenshot({ path: "/tmp/sketch.png" });
    await click("toolEdit");
    await p.selectOption("#brush", "Caption");
    await p.fill("#caption", "StudyFrog");
    await click("art");
    await click("rotate");
    await click("undo");
    await click("redo");
    await p.selectOption("#crop", "0.5625");
    await click("apply");
    await ready();
    console.log("edited", await p.textContent("#size"));
    await click("exportPhoto");
    await p.waitForSelector("#save");
    await click("toolMemories");
    await click("storeMedia");
    await p.check("#library input");
    await click("playStory");
    await p.waitForSelector("#story img");
    await click("playStory");
    await click("storyExport");
    await p.waitForSelector("#story a", { timeout: 40000 });
    await click("dismiss");
    console.log("memories");
    if (!process.env.WEBKIT) {
      await click("toolCamera");
      await p.waitForSelector("#snap:enabled");
      await p.selectOption("#lens", "Crown");
      await p.waitForSelector("#lens:enabled");
      console.log("lens", await p.textContent("#notice"));
      assert.equal(await p.inputValue("#lens"), "Crown");
      await click("snap");
      await ready();
      await click("toolCamera");
      await p.waitForSelector("#record:enabled");
      await click("record");
      await p.waitForTimeout(1500);
      await click("record");
      await ready();
      console.log("camera", await p.textContent("#size"));
      await p.selectOption("#mode", "720");
      await p.fill("#start", "0.1");
      await p.fill("#finish", "0.8");
      await p.selectOption("#speed", "2");
      await p.check("#mute");
      await p.selectOption("#turn", "transpose=clock,");
      await click("go");
      await p.waitForSelector("#save", { timeout: 60000 });
      console.log("video", await p.textContent("#message"));
    }
  }
  if (!process.env.TEST_PEER) {
    assert.deepEqual(errors, []);
    return;
  }
  const q = await page();
  async function code(tab) {
    const raw = await tab.inputValue("#outgoing");
    if (!process.env.LOOPBACK) return raw;
    // In isolated test contexts there is no multicast DNS. Both peers run here.
    const data = JSON.parse(atob(raw));
    data.sdp = data.sdp.replace(
      /(a=candidate:[^\r\n]+? )[^ ]+\.local /g,
      "$1127.0.0.1 ",
    );
    return btoa(JSON.stringify(data));
  }
  await click("toolConnect");
  await q.click("#toolConnect");
  if (!process.env.WEBKIT) {
    await p.check("#call");
    await q.check("#call");
  }
  await click("invite");
  await p.waitForFunction(() => document.querySelector("#outgoing").value);
  await q.fill("#incoming", await code(p));
  await q.click("#join");
  await q.waitForFunction(() => document.querySelector("#outgoing").value);
  await p.fill("#incoming", await code(q));
  await click("answer");
  await p.fill("#textMsg", "hello");
  await p.press("#textMsg", "Enter");
  await q.waitForSelector("#messages p");
  assert.equal(await q.textContent("#messages"), "Friend · hello");
  console.log("chat ok");
  assert.deepEqual(errors, []);
}
try {
  await run();
} finally {
  console.log(await p.textContent("#message"), await p.textContent("#notice"));
  await browser.close();
}
