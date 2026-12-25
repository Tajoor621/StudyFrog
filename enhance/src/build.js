copy("node_modules/@mediapipe/tasks-vision/wasm", "../vision", {
  recursive: true,
});
import { build } from "esbuild";
import { cpSync as copy } from "node:fs";
for (const name of ["index.html", "styles.css", "manifest.json"])
  copy(name, "../" + name);
for (const name of [
  "esrgan-slim",
  "esrgan-medium",
  "maxim-denoising",
  "maxim-deblurring",
  "maxim-enhancement",
])
  copy("node_modules/@upscalerjs/" + name + "/models", "../weights/" + name, {
    recursive: true,
  });
copy("node_modules/@ffmpeg/core/dist/esm", "../core", { recursive: true });
copy("node_modules/@ffmpeg/ffmpeg/dist/esm", "../ffmpeg", {
  recursive: true,
});
for (const suffix of ["", "-simd", "-threaded-simd"]) {
  const file = "tfjs-backend-wasm" + suffix + ".wasm";
  copy("node_modules/@tensorflow/tfjs-backend-wasm/dist/" + file, "../" + file);
}
await build({
  entryPoints: ["app.js", "ai-photo.js"],
  bundle: true,
  splitting: true,
  format: "esm",
  outdir: "..",
  external: ["./ffmpeg/index.js"],
  minify: true,
});
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const chunks = [
  ...readFileSync("../app.js", "utf8").matchAll(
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
  "sample.jpg",
  "result.png",
  ...chunks,
])
  version.update(readFileSync(name === "sw.js" ? name : "../" + name));
writeFileSync(
  "../sw.js",
  readFileSync("sw.js", "utf8")
    .replace("enhance-v7", "enhance-" + version.digest("hex").slice(0, 12))
    .replace(/["']__CHUNKS__["']/, JSON.stringify(chunks).slice(1, -1)),
);
