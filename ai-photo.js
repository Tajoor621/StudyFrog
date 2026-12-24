import * as tf from "@tensorflow/tfjs";
import { setWasmPaths } from "@tensorflow/tfjs-backend-wasm";
import Upscaler from "upscaler";
import slim2 from "@upscalerjs/esrgan-slim/2x";
import slim4 from "@upscalerjs/esrgan-slim/4x";
import medium2 from "@upscalerjs/esrgan-medium/2x";
import medium4 from "@upscalerjs/esrgan-medium/4x";
import blur from "@upscalerjs/maxim-deblurring";
import noise from "@upscalerjs/maxim-denoising";
import light from "@upscalerjs/maxim-enhancement";
const definitions = { slim2, slim4, medium2, medium4, blur, noise, light };
setWasmPaths(new URL("./", location.href).href);
export async function session(key, status) {
  status("Downloading AI model…", 0);
  await tf.setBackend("wasm");
  await tf.ready();
  const { _internals, ...model } = definitions[key];
  model.path =
    "./weights/" +
    _internals.name.split("/")[1] +
    "/" +
    _internals.path.slice(7);
  const engine = new Upscaler({ model });
  await engine.ready;
  const scale = model.scale || 1;
  return {
    dispose: () => engine.dispose(),
    async run(input, report = status) {
      // Keep even MAXIM boundary patches exactly 64 pixels wide. Discard the two-pixel halo.
      const patchSize = 64,
        padding = 2,
        step = patchSize - 2 * padding;
      const tile = document.createElement("canvas"),
        out = document.createElement("canvas");
      tile.width = tile.height = patchSize;
      out.width = input.width * scale;
      out.height = input.height * scale;
      const dst = out.getContext("2d"),
        src = tile.getContext("2d", { willReadFrequently: true });
      const total =
        Math.ceil(input.width / step) * Math.ceil(input.height / step);
      let n = 0;
      for (let y = 0; y < input.height; y += step)
        for (let x = 0; x < input.width; x += step) {
          const left = Math.max(
              0,
              Math.min(x - padding, input.width - patchSize),
            ),
            top = Math.max(0, Math.min(y - padding, input.height - patchSize));
          src.clearRect(0, 0, patchSize, patchSize);
          src.drawImage(input, -left, -top);
          const result = await engine.upscale(tile, {
            patchSize,
            padding,
            output: "tensor",
          });
          try {
            const rgb = tf.tidy(() => result.round().toInt());
            const bytes = await tf.browser.toPixels(rgb);
            rgb.dispose();
            dst.putImageData(
              new ImageData(bytes, patchSize * scale),
              left * scale,
              top * scale,
              (x - left) * scale,
              (y - top) * scale,
              step * scale,
              step * scale,
            );
          } finally {
            result.dispose();
          }
          report("Enhancing tile " + ++n + "/" + total, n / total);
          if (n % 3 === 0) await tf.nextFrame();
        }
      return out;
    },
  };
}
// TFJS WASM lacks Einsum. Lower the three contractions in the MAXIM graphs
// to transposes and dense matrix products on the same WASM backend.
tf.registerKernel({
  kernelName: "Einsum",
  backendName: "wasm",
  kernelFunc: ({ inputs, attrs }) =>
    tf.tidy(() => {
      const [a, b] = inputs;
      function project(x, w) {
        return tf
          .matMul(x.reshape([-1, w.shape[0]]), w)
          .reshape([...x.shape.slice(0, -1), w.shape[1]]);
      }
      switch (attrs.equation) {
        case "abcg,gf->abcf":
          return project(a, b);
        case "abgd,gf->abdf":
          return project(a.transpose([0, 1, 3, 2]), b);
        case "gb,cgef->bcef":
          return project(b.transpose([0, 2, 3, 1]), a).transpose([3, 0, 1, 2]);
        default:
          throw Error("Unsupported contraction " + attrs.equation);
      }
    }),
});
