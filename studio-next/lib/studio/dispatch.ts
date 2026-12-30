/** Routes a validated job to the backend that serves its mode. No mode is faked. */
import { createImageGenerator, imageProfile } from "../services/image-generation";
import { createVideoWaterfall, VideoGenerationError } from "../services/video-waterfall";
import { comfyConfigured } from "./comfyui-client";
import { renderCamera, resizePicture } from "./cpu-media";
import { enhanceImage } from "./enhance";
import type { NormalizedJob } from "./jobs";
import type { Mode } from "./modes";

type Env = Readonly<Record<string, string | undefined>>;
type Fetch = typeof fetch;

export type VideoOutput = { videoUrl: string; provider: string } | { videoBytes: Uint8Array; provider: string };

export type JobOutput =
  | { kind: "picture"; bytes: Uint8Array; seed?: number }
  | ({ kind: "video" } & VideoOutput);

export type Runners = {
  picture(job: Extract<NormalizedJob, { mode: "create" | "transform" }>, signal: AbortSignal): Promise<Uint8Array>;
  enhance(job: Extract<NormalizedJob, { mode: "enhance" }>, signal: AbortSignal): Promise<Uint8Array>;
  animate(job: Extract<NormalizedJob, { mode: "animate" }>, signal: AbortSignal): Promise<VideoOutput>;
};

/** Which modes have a configured backend. Shown in the app so users know what is ready. */
export function availability(env: Env): Record<Mode, boolean> {
  const local = comfyConfigured(env);
  const video = Boolean(env.VIDEO_LOCAL_ORIGIN || env.VIDEO_FREE_PROXY_ORIGIN || env.VIDEO_ENABLE_MOCK === "1");
  return { create: local, transform: local, enhance: local, animate: video };
}

/** Fetch only the specific authenticated local bridge result, never an arbitrary remote URL. */
export async function readLocalVideo(url: string, env: Env, signal: AbortSignal, request: Fetch = fetch): Promise<Uint8Array> {
  const target = new URL(url);
  const base = new URL(env.VIDEO_LOCAL_ORIGIN ?? "");
  if (target.origin !== base.origin || !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
    !/^\/engine\/results\/[a-f0-9]{32}$/.test(target.pathname) || target.search || target.hash || target.username || target.password) {
    throw new VideoGenerationError([]);
  }
  const limit = 128_000_000;
  const response = await request(target, { signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]), redirect: "error", cache: "no-store" });
  if (!response.ok || !response.body || response.headers.get("content-type")?.split(";")[0] !== "video/mp4" ||
    Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new VideoGenerationError([]);
  }
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new VideoGenerationError([]); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let position = 0;
  for (const chunk of chunks) { bytes.set(chunk, position); position += chunk.length; }
  if (bytes.length < 16 || new TextDecoder().decode(bytes.slice(4, 8)) !== "ftyp") throw new VideoGenerationError([]);
  return bytes;
}

export function defaultRunners(env: Env, request: Fetch = fetch): Runners {
  return {
    picture: (job, signal) => createImageGenerator(env, request).generateImage(job.prompt, imageProfile(env) === "sd15" ? "sd15" : "flux-schnell", signal, {
      aspect: job.aspect, steps: job.steps, seed: job.seed,
      source: job.mode === "transform" ? job.source : undefined,
      strength: job.mode === "transform" ? job.strength : undefined,
    }),
    enhance: (job, signal) => job.engine === "resize" ? resizePicture(job.image, job.scale, signal) : enhanceImage({ env, source: job.image, scale: job.scale, signal, request }),
    animate: async (job, signal) => {
      if (job.engine === "camera") return { videoBytes: await renderCamera(job.image, job.aspectRatio, job.durationSeconds ?? 5, job.effect ?? "push-in", signal), provider: "FFmpeg camera motion (not AI)" };
      if (job.engine === "ai" && env.VIDEO_LOCAL_KIND !== "studyfrog-ltx") throw new VideoGenerationError([]);
      // New UI never uses the development sample, or silently substitutes remote generation.
      const selectedEnv = { ...env, VIDEO_ENABLE_MOCK: undefined,
        ...(job.engine === "ai" && { VIDEO_FREE_PROXY_ORIGIN: undefined }),
        ...(job.engine === "compatible" && env.VIDEO_LOCAL_KIND === "studyfrog-ltx" && { VIDEO_LOCAL_ORIGIN: undefined }),
      };
      const dataUrl = "data:image/png;base64," + Buffer.from(job.image).toString("base64");
      const result = await createVideoWaterfall({ env: selectedEnv, request }).generateVideo(job.prompt, dataUrl, {
        aspectRatio: job.aspectRatio, durationSeconds: job.durationSeconds, signal, allowRemote: job.allowRemote,
      });
      if (job.engine === "ai" && result.provider === "local-studyfrog-ltx") {
        return { videoBytes: await readLocalVideo(result.videoUrl, selectedEnv, signal, request), provider: result.provider };
      }
      return result;
    },
  };
}

export async function runJob(job: NormalizedJob, env: Env, runners: Runners, signal: AbortSignal): Promise<JobOutput> {
  switch (job.mode) {
    case "create":
    case "transform":
      return { kind: "picture", bytes: await runners.picture(job, signal), seed: job.seed };
    case "enhance":
      return { kind: "picture", bytes: await runners.enhance(job, signal) };
    case "animate": {
      const video = await runners.animate(job, signal);
      return { kind: "video", ...video };
    }
  }
}
