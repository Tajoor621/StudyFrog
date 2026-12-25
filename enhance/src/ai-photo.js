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

// Magenta SketchRNN v6 checkpoints. Sample the pen state and correlated
// bivariate Gaussian mixture at each recurrent step in normalized coordinates.
export async function sketch(subject, ink, paper, report) {
  await tf.setBackend("wasm");
  const response = await fetch("./sketch/" + subject + ".json");
  if (!response.ok) throw Error("Connect to download this sketch model.");
  const [info, dims, strings] = await response.json();
  const weights = strings.map((str, i) => {
    const bytes = Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
    return tf.tensor(
      Float32Array.from(new Int16Array(bytes.buffer), (v) => (10 * v) / 32767),
      dims[i],
    );
  });
  const [head, bias, xw, hw, b] = weights,
    k = tf.concat([xw, hw], 0);
  let c = tf.zeros([1, dims[0][0]]),
    h = tf.zerosLike(c),
    input = [0, 0, 1, 0, 0],
    x = 0,
    y = 0;
  const points = [[0, 0, false]];
  function pick(logits) {
    const max = Math.max(...logits),
      p = Array.from(logits, (v) => Math.exp((v - max) / 0.55));
    let r = Math.random() * p.reduce((a, b) => a + b);
    return Math.max(
      0,
      p.findIndex((v) => (r -= v) <= 0),
    );
  }
  try {
    for (let i = 0; i < info.max_seq_len; i++) {
      const [nc, nh, z] = tf.tidy(() => {
        const [nc, nh] = tf.basicLSTMCell(
          tf.scalar(1),
          k,
          b,
          tf.tensor2d([input]),
          c,
          h,
        );
        return [nc, nh, tf.add(nh.matMul(head), bias)];
      });
      tf.dispose([c, h]);
      c = nc;
      h = nh;
      const raw = z.dataSync();
      z.dispose();
      const state = pick(raw.slice(0, 3)),
        j = 3 + pick(raw.slice(3, 23));
      if (state === 2) break;
      const angle = 2 * Math.PI * Math.random(),
        radius = Math.sqrt(-1.2 * Math.log(1 - Math.random()));
      const u = radius * Math.cos(angle),
        v = radius * Math.sin(angle),
        corr = Math.tanh(raw[j + 100]);
      const dx = raw[j + 20] + Math.exp(raw[j + 60]) * u,
        dy =
          raw[j + 40] +
          Math.exp(raw[j + 80]) * (corr * u + Math.sqrt(1 - corr * corr) * v);
      points.push([(x += dx), (y += dy), input[2]]);
      input = [dx, dy, 1 - state, state, 0];
      if (i % 12 === 0) {
        report("Drawing stroke " + (i + 1));
        await tf.nextFrame();
      }
    }
  } finally {
    tf.dispose([...weights, c, h, k]);
  }
  if (points.length < 4) throw Error("Empty sketch. Generate again.");
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 768;
  const ctx = canvas.getContext("2d"),
    xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs),
    height = Math.max(...ys) - Math.min(...ys),
    s = 650 / Math.max(w, height);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 768, 768);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 7;
  ctx.lineCap = ctx.lineJoin = "round";
  for (const [x, y, draw] of points)
    ctx[draw ? "lineTo" : "moveTo"](
      384 + (x - Math.min(...xs) - w / 2) * s,
      384 + (y - Math.min(...ys) - height / 2) * s,
    );
  ctx.stroke();
  return new Promise((resolve) => canvas.toBlob(resolve));
}
