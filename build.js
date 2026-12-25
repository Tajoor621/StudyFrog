import { build } from "esbuild";
import { cpSync as copy, mkdirSync } from "node:fs";
mkdirSync("dist", { recursive: true });
for (const name of [
  "index.html",
  "study.html",
  "styles.css",
  "sw.js",
  "manifest.json",
  "sample.jpg",
  "result.png",
  "screen390.png",
  "screen1366.png",
  "manifest.webmanifest",
  "branding",
  "web",
  "content",
])
  copy(name, "dist/" + name, { recursive: true });
for (const name of [
  "esrgan-slim",
  "esrgan-medium",
  "maxim-denoising",
  "maxim-deblurring",
  "maxim-enhancement",
])
  copy("node_modules/@upscalerjs/" + name + "/models", "dist/weights/" + name, {
    recursive: true,
  });
copy("node_modules/@ffmpeg/core/dist/esm", "dist/core", { recursive: true });
copy("node_modules/@ffmpeg/ffmpeg/dist/esm", "dist/ffmpeg", {
  recursive: true,
});
for (const suffix of ["", "-simd", "-threaded-simd"]) {
  const file = "tfjs-backend-wasm" + suffix + ".wasm";
  copy(
    "node_modules/@tensorflow/tfjs-backend-wasm/dist/" + file,
    "dist/" + file,
  );
}
await build({
  entryPoints: ["app.js", "ai-photo.js"],
  bundle: true,
  splitting: true,
  format: "esm",
  outdir: "dist",
  external: ["./ffmpeg/index.js"],
  minify: true,
});
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const chunks = [
  ...readFileSync("dist/app.js", "utf8").matchAll(
    /(?:import|from)\s*['"]\.\/(chunk-[A-Z0-9]+\.js)['"]/g,
  ),
].map((m) => m[1]);
const version = createHash("sha256");
for (const name of [
  "app.js",
  "styles.css",
  "index.html",
  "manifest.json",
  "sw.js",
  ...chunks,
])
  version.update(readFileSync("dist/" + name));
writeFileSync(
  "dist/sw.js",
  readFileSync("sw.js", "utf8")
    .replace("web-v7", "web-" + version.digest("hex").slice(0, 12))
    .replace(/["']__CHUNKS__["']/, JSON.stringify(chunks).slice(1, -1)),
);
