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
const png = await p.evaluate(async () => {
  let s = await (await import("./ai-photo.js")).session("slim2", () => {}),
    c = document.createElement("canvas");
  c.width = 480;
  c.height = 320;
  const img = new Image();
  img.src = "sample.jpg";
  await img.decode();
  c.getContext("2d").drawImage(img, 0, 0, 480, 320);
  return (await s.run(c)).toDataURL().split(",")[1];
});
(await import("node:fs")).writeFileSync(
  "../result.png",
  Buffer.from(png, "base64"),
);
await b.close();
