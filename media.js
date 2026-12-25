// Safari may decode a Photos asset through an image element even when
// createImageBitmap rejects the same blob.
export async function decodeImage(blob) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(blob);
    } catch {}
  }
  const img = new Image();
  const url = URL.createObjectURL(blob);
  try {
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () =>
        reject(
          Error("Cannot open this image. Export a JPEG or PNG and try again."),
        );
      img.src = url;
    });
    img.close = () => img.removeAttribute("src");
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function drawPhoto(image, target, limit) {
  const ratio = Math.min(
    1,
    Math.sqrt(limit / (image.width * image.height)),
    8192 / Math.max(image.width, image.height),
  );
  target.width = Math.max(1, Math.floor(image.width * ratio));
  target.height = Math.max(1, Math.floor(image.height * ratio));
  const ctx = target.getContext("2d");
  if (!ctx) throw Error("Low canvas memory. Close other tabs and retry.");
  ctx.drawImage(image, 0, 0, target.width, target.height);
  return target;
}
