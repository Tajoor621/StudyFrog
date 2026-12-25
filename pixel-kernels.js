// Work in horizontal strips with a four-row halo to bound scratch memory.
export async function tune(
  canvas,
  [sharp, structure, shadow, highlight],
  status,
) {
  if (!sharp && !structure && !shadow && !highlight) return;
  const { width: w, height: h } = canvas,
    ctx = canvas.getContext("2d");
  let previous;
  for (let y = 0; y < h; y += 128) {
    const rows = Math.min(128, h - y),
      top = Math.max(0, y - 4);
    const input = ctx.getImageData(0, top, w, Math.min(h, y + rows + 4) - top);
    if (previous) input.data.set(previous);
    previous = input.data.slice(
      (y + rows - top - 4) * w * 4,
      (y + rows - top) * w * 4,
    );
    const d = input.data,
      out = ctx.createImageData(w, rows);
    const lum = new Float32Array(d.length / 4);
    for (let i = 0; i < lum.length; i++)
      lum[i] =
        0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2];
    for (let j = 0; j < rows * w; j++) {
      const i = j + (y - top) * w,
        x = i % w,
        l = lum[i],
        t = l / 255;
      let sum = 0,
        weights = 0,
        detail = 0;
      for (const offset of [-1, 1, -w, w]) {
        if ((offset === -1 && !x) || (offset === 1 && x === w - 1)) continue;
        detail += l - (lum[i + offset] ?? l);
        if (structure) {
          if (
            Math.abs(offset) === 1 &&
            (x + 4 * offset < 0 || x + 4 * offset >= w)
          )
            continue;
          const diff = l - (lum[i + 4 * offset] ?? l),
            weight = 1 / (1 + (diff * diff) / 900);
          sum += weight * diff;
          weights += weight;
        }
      }
      const delta =
        (sharp * detail) / 200 +
        (structure * sum) / (100 * (weights + 0.01)) +
        t * (1 - t) * (shadow * (1 - t) + highlight * t) * 3;
      for (let c = 0; c < 3; c++) out.data[j * 4 + c] = d[i * 4 + c] + delta;
      out.data[j * 4 + 3] = d[i * 4 + 3];
    }
    ctx.putImageData(out, 0, y);
    status("Adjusting detail…", (y + rows) / h);
    await new Promise(requestAnimationFrame);
  }
}
