import { cpSync, readdirSync, statSync } from "node:fs";
import { relative } from "node:path";
const generated = new Set(["sw.js"]);
function copy(source, target, options) {
  cpSync(source, target, options);
  const name = relative("..", target);
  if (statSync(source).isDirectory()) {
    for (const entry of readdirSync(source, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (entry.isFile())
        generated.add(
          name + "/" + relative(source, entry.parentPath + "/" + entry.name),
        );
    }
  } else generated.add(name);
}

copy("node_modules/@mediapipe/tasks-vision/wasm", "../vision", {
  recursive: true,
});
import { build } from "esbuild";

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
const bundle = await build({
  metafile: true,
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

for (const file of Object.keys(bundle.metafile.outputs))
  generated.add(relative("..", file));
const inventory = [...generated]
  .map((path) => path.replaceAll("\\", "/"))
  .sort();
writeFileSync("../generated-files.txt", inventory.join("\n") + "\n");
console.log(inventory.join("\n"));
const stale = readdirSync("..").filter(
  (name) => /\.(js|wasm)$/.test(name) && !generated.has(name),
);
if (stale.length) throw Error("Remove obsolete bundles: " + stale.join(", "));
