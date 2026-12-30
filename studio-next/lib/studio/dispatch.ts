/** Routes a validated job to the backend that serves its mode. No mode is faked. */
import { createImageGenerator } from "../services/image-generation";
import { createVideoWaterfall } from "../services/video-waterfall";
import { comfyConfigured } from "./comfyui-client";
import { enhanceImage } from "./enhance";
import type { NormalizedJob } from "./jobs";
import type { Mode } from "./modes";

type Env = Readonly<Record<string, string | undefined>>;
type Fetch = typeof fetch;

export type JobOutput =
  | { kind: "picture"; bytes: Uint8Array; seed?: number }
  | { kind: "video"; videoUrl: string; provider: string };

export type Runners = {
  picture(job: Extract<NormalizedJob, { mode: "create" | "transform" }>, signal: AbortSignal): Promise<Uint8Array>;
  enhance(job: Extract<NormalizedJob, { mode: "enhance" }>, signal: AbortSignal): Promise<Uint8Array>;
  animate(job: Extract<NormalizedJob, { mode: "animate" }>, signal: AbortSignal): Promise<{ videoUrl: string; provider: string }>;
};

/** Which modes have a configured backend. Shown in the app so users know what is ready. */
export function availability(env: Env): Record<Mode, boolean> {
  const local = comfyConfigured(env);
  const video = Boolean(env.VIDEO_LOCAL_ORIGIN || env.VIDEO_FREE_PROXY_ORIGIN || env.VIDEO_ENABLE_MOCK === "1");
  return { create: local, transform: local, enhance: local, animate: video };
}

export function defaultRunners(env: Env, request: Fetch = fetch): Runners {
  return {
    picture: (job, signal) => createImageGenerator(env, request).generateImage(job.prompt, "flux-schnell", signal, {
      aspect: job.aspect, steps: job.steps, seed: job.seed,
      source: job.mode === "transform" ? job.source : undefined,
      strength: job.mode === "transform" ? job.strength : undefined,
    }),
    enhance: (job, signal) => enhanceImage({ env, source: job.image, scale: job.scale, signal, request }),
    animate: async (job, signal) => {
      const dataUrl = "data:image/png;base64," + Buffer.from(job.image).toString("base64");
      return createVideoWaterfall({ env, request }).generateVideo(job.prompt, dataUrl, {
        aspectRatio: job.aspectRatio, durationSeconds: job.durationSeconds, signal, allowRemote: job.allowRemote,
      });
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
      return { kind: "video", videoUrl: video.videoUrl, provider: video.provider };
    }
  }
}
