/** Server-only adapter for a local ComfyUI instance. No hosted inference. */
import { randomInt, randomUUID } from "node:crypto";
import { cancelComfyJob } from "../studio/comfy-cancel";

export const MAX_IMAGE_BYTES = 8_000_000;
export const MAX_SOURCE_IMAGE_BYTES = 8_000_000;
export const DEFAULT_STRENGTH = 0.6;

// FLUX latents need dimensions that are multiples of 16. Every preset meets that
// and stays within 1024 x 1024 pixels.
export const IMAGE_ASPECTS = {
  "1:1": { width: 768, height: 768 },
  "16:9": { width: 1024, height: 576 },
  "9:16": { width: 576, height: 1024 },
  "4:3": { width: 1024, height: 768 },
} as const;
export type ImageAspect = keyof typeof IMAGE_ASPECTS;

export type ImageOptionsInput = {
  aspect?: unknown;
  steps?: unknown;
  seed?: unknown;
  source?: unknown;
  strength?: unknown;
};
export type ResolvedImageOptions = {
  aspect: ImageAspect;
  steps: number;
  seed: number;
  source?: Uint8Array;
  strength?: number;
};

type Env = Readonly<Record<string, string | undefined>>;
type Fetch = typeof fetch;
type Node = { class_type: string; inputs: Record<string, unknown> };

export class ImageGenerationError extends Error {
  constructor(public readonly kind: "unconfigured" | "backend") {
    super(kind);
  }
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
export const hasPngSignature = (bytes: Uint8Array) =>
  bytes.length >= 24 && PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);

/** Validates user options and resolves defaults. Throws TypeError with a safe message. */
export function resolveImageOptions(input: ImageOptionsInput = {}): ResolvedImageOptions {
  const aspect = input.aspect === undefined ? "1:1" : input.aspect;
  if (typeof aspect !== "string" || !Object.hasOwn(IMAGE_ASPECTS, aspect)) {
    throw new TypeError("Choose a supported image size: 1:1, 16:9, 9:16, or 4:3.");
  }
  const steps = input.steps === undefined ? 4 : input.steps;
  if (typeof steps !== "number" || !Number.isInteger(steps) || steps < 1 || steps > 8) {
    throw new TypeError("Steps must be a whole number from 1 to 8.");
  }
  const seed = input.seed === undefined ? randomInt(2 ** 32) : input.seed;
  if (typeof seed !== "number" || !Number.isInteger(seed) || seed < 0 || seed > 4_294_967_295) {
    throw new TypeError("Seed must be a whole number from 0 to 4294967295.");
  }
  let source: Uint8Array | undefined;
  if (input.source !== undefined) {
    if (!(input.source instanceof Uint8Array) || input.source.byteLength > MAX_SOURCE_IMAGE_BYTES ||
        !hasPngSignature(input.source)) {
      throw new TypeError("The source image must be a PNG up to 8 MB.");
    }
    source = input.source;
  }
  let strength: number | undefined;
  if (source) {
    const value = input.strength === undefined ? DEFAULT_STRENGTH : input.strength;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0.05 || value > 1) {
      throw new TypeError("Strength must be between 0.05 and 1.");
    }
    strength = value;
  } else if (input.strength !== undefined) {
    throw new TypeError("Strength applies only when a source image is provided.");
  }
  return { aspect: aspect as ImageAspect, steps, seed, source, strength };
}

function ksampler(latent: string, seed: number, steps: number, denoise: number): Node {
  return {
    class_type: "KSampler",
    inputs: {
      model: ["1", 0], positive: ["4", 0], negative: ["5", 0], latent_image: [latent, 0],
      seed, steps, cfg: 1, sampler_name: "euler", scheduler: "simple", denoise,
    },
  };
}

function fluxWorkflow(prompt: string, options: ResolvedImageOptions, source?: { name: string }): Record<string, Node> {
  const { width, height } = IMAGE_ASPECTS[options.aspect];
  const shared: Record<string, Node> = {
    "1": { class_type: "UNETLoader", inputs: { unet_name: "flux1-schnell.safetensors", weight_dtype: "default" } },
    "2": { class_type: "DualCLIPLoader", inputs: { clip_name1: "clip_l.safetensors", clip_name2: "t5xxl_fp8_e4m3fn.safetensors", type: "flux", device: "default" } },
    "3": { class_type: "VAELoader", inputs: { vae_name: "ae.safetensors" } },
    "4": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["2", 0] } },
    "5": { class_type: "ConditioningZeroOut", inputs: { conditioning: ["4", 0] } },
    "8": { class_type: "VAEDecode", inputs: { samples: ["7", 0], vae: ["3", 0] } },
    "9": { class_type: "PreviewImage", inputs: { images: ["8", 0] } },
  };
  if (!source) {
    return {
      ...shared,
      "6": { class_type: "EmptySD3LatentImage", inputs: { width, height, batch_size: 1 } },
      "7": ksampler("6", options.seed, options.steps, 1),
    };
  }
  // Image-to-image: encode the uploaded PNG and denoise it by the chosen strength.
  return {
    ...shared,
    "7": ksampler("12", options.seed, options.steps, options.strength ?? DEFAULT_STRENGTH),
    "10": { class_type: "LoadImage", inputs: { image: source.name, upload: "image" } },
    "11": { class_type: "ImageScale", inputs: { image: ["10", 0], upscale_method: "lanczos", width, height, crop: "center" } },
    "12": { class_type: "VAEEncode", inputs: { pixels: ["11", 0], vae: ["3", 0] } },
  };
}

export const SD15_ASPECTS = {
  "1:1": { width: 512, height: 512 },
  "16:9": { width: 640, height: 360 },
  "9:16": { width: 360, height: 640 },
  "4:3": { width: 576, height: 432 },
} as const;
export const SD15_CHECKPOINT = "v1-5-pruned-emaonly-fp16.safetensors";
export function imageProfile(env: Env): "sd15" | "flux" {
  return env.IMAGE_COMFYUI_PROFILE === "sd15" ? "sd15" : "flux";
}

/** Single-checkpoint SD 1.5 profile for machines that cannot run FLUX. */
export function sd15Workflow(prompt: string, options: ResolvedImageOptions, source?: { name: string }): Record<string, Node> {
  const { width, height } = SD15_ASPECTS[options.aspect];
  const graph: Record<string, Node> = {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: SD15_CHECKPOINT } },
    "4": { class_type: "CLIPTextEncode", inputs: { text: prompt, clip: ["1", 1] } },
    "5": { class_type: "CLIPTextEncode", inputs: { text: "", clip: ["1", 1] } },
    "8": { class_type: "VAEDecode", inputs: { samples: ["7", 0], vae: ["1", 2] } },
    "9": { class_type: "PreviewImage", inputs: { images: ["8", 0] } },
    "7": { class_type: "KSampler", inputs: { model: ["1", 0], positive: ["4", 0], negative: ["5", 0],
      latent_image: [source ? "12" : "6", 0], seed: options.seed, steps: 8 + options.steps * 4,
      cfg: 7, sampler_name: "euler", scheduler: "normal", denoise: source ? options.strength ?? DEFAULT_STRENGTH : 1 } },
  };
  if (!source) graph["6"] = { class_type: "EmptyLatentImage", inputs: { width, height, batch_size: 1 } };
  else {
    graph["10"] = { class_type: "LoadImage", inputs: { image: source.name, upload: "image" } };
    graph["11"] = { class_type: "ImageScale", inputs: { image: ["10", 0], upscale_method: "lanczos", width, height, crop: "center" } };
    graph["12"] = { class_type: "VAEEncode", inputs: { pixels: ["11", 0], vae: ["1", 2] } };
  }
  return graph;
}

async function readBounded(response: Response, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new ImageGenerationError("backend");
  }
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new ImageGenerationError("backend");
      }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.byteLength; }
  return bytes;
}

const safeName = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9_.-]{1,180}\.png$/.test(value);

export function createImageGenerator(env: Env, request: Fetch = fetch, pollMs = 1500) {
  return {
    async generateImage(prompt: string, model: "flux-schnell" | "sd15", signal: AbortSignal,
      options: ResolvedImageOptions = resolveImageOptions()) {
      if (!prompt.trim() || prompt.length > 2000 || (model !== "flux-schnell" && model !== "sd15")) throw new TypeError("Invalid image request");
      let base: URL;
      try {
        base = new URL(env.IMAGE_COMFYUI_ORIGIN ?? "");
        if (!["http:", "https:"].includes(base.protocol) || !["127.0.0.1", "[::1]"].includes(base.hostname) ||
          base.username || base.password || base.pathname !== "/" || base.search || base.hash) throw new Error();
      } catch { throw new ImageGenerationError("unconfigured"); }
      const timeoutMs = Number(env.IMAGE_COMFYUI_TIMEOUT_MS ?? 600_000);
      if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 1_800_000) {
        throw new ImageGenerationError("unconfigured");
      }
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
      deadline.throwIfAborted();
      const call = (path: string, init?: RequestInit) => request(new URL(path, base), {
        ...init, signal: deadline, redirect: "error", cache: "no-store",
      });
      const json = async (path: string, init?: RequestInit) =>
        JSON.parse(new TextDecoder().decode(await readBounded(await call(path, init), 512_000)));

      let source: { name: string } | undefined;
      if (options.source) {
        // ComfyUI stores uploads in its input folder. The adapter does not delete them.
        const form = new FormData();
        const filename = `studyfrog-src-${randomUUID()}.png`;
        form.append("image", new Blob([new Uint8Array(options.source)], { type: "image/png" }), filename);
        form.append("type", "input");
        form.append("overwrite", "false");
        const uploaded = await json("/upload/image", { method: "POST", body: form });
        if (!safeName(uploaded?.name) || (uploaded.subfolder !== undefined && uploaded.subfolder !== "")) {
          throw new ImageGenerationError("backend");
        }
        source = { name: uploaded.name };
      }

      const queued = await json("/prompt", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: model === "sd15" ? sd15Workflow(prompt.trim(), options, source) : fluxWorkflow(prompt.trim(), options, source) }),
      });
      const id: unknown = queued?.prompt_id;
      if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id)) throw new ImageGenerationError("backend");

      try {
        for (;;) {
          await new Promise<void>((resolve, reject) => {
            if (deadline.aborted) return reject(deadline.reason);
            const abort = () => { clearTimeout(timer); reject(deadline.reason); };
            const timer = setTimeout(() => { deadline.removeEventListener("abort", abort); resolve(); }, pollMs);
            deadline.addEventListener("abort", abort, { once: true });
          });
          const history = await json("/history/" + id);
          const entry = history?.[id];
          if (!entry) continue;
          if (entry.status?.status_str !== "success" || entry.status?.completed !== true) throw new ImageGenerationError("backend");
          const image = entry.outputs?.["9"]?.images?.[0];
          if (image?.type !== "temp" || typeof image.filename !== "string" ||
              !/^[a-zA-Z0-9_.-]{1,180}\.png$/.test(image.filename) ||
              (image.subfolder !== undefined && image.subfolder !== "")) throw new ImageGenerationError("backend");
          const result = await call("/view?" + new URLSearchParams({ filename: image.filename, type: "temp" }));
          const bytes = await readBounded(result, MAX_IMAGE_BYTES);
          if (bytes.length < 24 || !PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) {
            throw new ImageGenerationError("backend");
          }
          return bytes;
        }
      } finally {
        if (deadline.aborted) await cancelComfyJob(base, id, request, env.IMAGE_COMFYUI_TARGETED_CANCEL === "1");
      }
    },
  };
}
