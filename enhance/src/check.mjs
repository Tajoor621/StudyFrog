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
for (const k of [
  "slim2",
  "slim4",
  "medium2",
  "medium4",
  "noise",
  "light",
  "blur",
]) {
  const width = await p.evaluate(async (k) => {
    try {
      let s = await (await import("./ai-photo.js")).session(k, () => {}),
        c = document.createElement("canvas");
      c.width = c.height = 60;
      c.getContext("2d").fillStyle = "#ca9465";
      c.getContext("2d").fillRect(0, 0, 64, 64);
      let out = await s.run(c);
      await s.dispose();
      return out.width;
    } catch (e) {
      return e.stack.slice(0, 450);
    }
  }, k);
  console.log(k, width);
  if (width !== 60 * (Number(k.at(-1)) || 1)) process.exitCode = 1;
}
await b.close();
