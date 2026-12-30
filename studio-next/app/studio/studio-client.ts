export type JobResult =
  | { kind: "picture"; blob: Blob; seed?: number }
  | { kind: "video"; videoUrl: string; provider: string; blob?: Blob };

/** Sends one job to the single studio API and returns a picture or a video. */
export async function submitStudioJob(body: Record<string, unknown>, signal: AbortSignal): Promise<JobResult> {
  const response = await fetch("/api/studio/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-StudyForge-Studio": "1" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw new Error(typeof detail?.error === "string" ? detail.error : "Generation failed. Try again.");
  }
  if (response.headers.get("content-type") === "image/png") {
    const header = response.headers.get("X-StudyForge-Seed");
    return { kind: "picture", blob: await response.blob(), seed: header === null ? undefined : Number(header) };
  }
  if (response.headers.get("content-type") === "video/mp4") {
    const blob = await response.blob();
    return { kind: "video", videoUrl: URL.createObjectURL(blob), blob, provider: response.headers.get("X-StudyForge-Provider") ?? "Local video" };
  }
  const data = await response.json();
  if (typeof data?.videoUrl !== "string" || typeof data?.provider !== "string") {
    throw new Error("The video engine returned an unexpected answer.");
  }
  return { kind: "video", videoUrl: data.videoUrl, provider: data.provider };
}

/** Converts a PNG file to base64 without exceeding the call stack on large files. */
export async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Camera roll JPEG/WebP is normalized to the bounded PNG API contract locally. */
export async function preparePicture(file: File): Promise<File> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("Choose a PNG, JPEG or WebP picture.");
  if (file.size > 8_000_000) throw new Error("Choose a picture up to 8 MB.");
  if (file.type === "image/png") return file;
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 16_000_000) throw new Error("Choose a picture up to 16 megapixels.");
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image conversion is unavailable.");
    context.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Image conversion failed.")), "image/png"));
    if (blob.size > 8_000_000) throw new Error("The converted PNG exceeds 8 MB. Choose a smaller picture.");
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".png", { type: "image/png" });
  } finally { bitmap.close(); }
}
