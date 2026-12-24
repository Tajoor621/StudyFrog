import { chromium } from "playwright-core";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const p = await b.newPage();
p.on("pageerror", (e) => console.log(e.message));
p.on("response", (r) => {
  if (!r.ok()) console.log(r.url());
});
await p.goto("http://localhost:8811/enhance/");
await p.waitForSelector("#split");
for (const [width, height] of [
  [390, 844],
  [1366, 900],
]) {
  await p.setViewportSize({ width, height });
  await p.screenshot({ path: "../screen" + width + ".png" });
}
await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
await p.context().setOffline(true);
await p.reload();
await p.waitForSelector("#split");
console.log("offline ok");
await p.context().setOffline(false);
await p.click("#video");
await p.setInputFiles("#file", "/tmp/input.mp4");
for (const mode of ["1080", "ai", "2160"]) {
  await p.selectOption("#mode", mode);
  await p.click("#go");
  await p.waitForFunction(
    () => !document.querySelector("fieldset").disabled,
    null,
    { timeout: 120000 },
  );
  console.log(mode, await p.textContent("#message"));
  if (await p.isVisible("#save")) {
    const d = p.waitForEvent("download");
    await p.click("#save");
    await (await d).saveAs("/tmp/" + mode + ".mp4");
  }
}
await p.click("#photo");
await p.waitForSelector("#split");
await p.setInputFiles("#file", "../../branding/studyfrog-icon-192.png");
await p.waitForFunction(() =>
  document.querySelector("#size").textContent.startsWith("192"),
);
await p.check("#cloud");
await p.route("https://**", (r) => r.abort());
await p.locator("#tuning input").first().press("ArrowRight");
await p.click("#go");
await p.waitForFunction(
  () => !document.querySelector("fieldset").disabled,
  null,
  { timeout: 120000 },
);
console.log(await p.textContent("#message"), await p.textContent("#size"));
await b.close();
