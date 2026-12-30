export type JobResult =
  | { kind: "picture"; blob: Blob; seed?: number }
  | { kind: "video"; videoUrl: string; provider: string };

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
