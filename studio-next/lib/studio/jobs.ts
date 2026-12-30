import {
  hasPngSignature,
  MAX_SOURCE_IMAGE_BYTES,
  resolveImageOptions,
  type ImageAspect,
} from "../services/image-generation";
import { MODES, type Mode } from "./modes";
import { ENHANCE_SCALES, type EnhanceScale } from "./enhance";

export const MAX_PROMPT = 2000;
export const VIDEO_ASPECTS = ["16:9", "9:16", "1:1"] as const;
export type VideoAspect = (typeof VIDEO_ASPECTS)[number];
export const CAMERA_EFFECTS = ["push-in", "pull-back", "pan-left", "pan-right"] as const;
export type CameraEffect = (typeof CAMERA_EFFECTS)[number];
export const VIDEO_ENGINES = ["camera", "ai", "compatible"] as const;
export type VideoEngine = (typeof VIDEO_ENGINES)[number];
export type EnhanceEngine = "ai" | "resize";
export const DEFAULT_MOTION_PROMPT = "Gentle, natural motion. Keep the same subject, scene, and camera.";

export type NormalizedJob =
  | { mode: "create"; prompt: string; aspect: ImageAspect; steps: number; seed: number }
  | { mode: "transform"; prompt: string; aspect: ImageAspect; steps: number; seed: number; source: Uint8Array; strength: number }
  | { mode: "animate"; prompt: string; image: Uint8Array; aspectRatio: VideoAspect; durationSeconds?: number; allowRemote: boolean; engine?: VideoEngine; effect?: CameraEffect }
  | { mode: "enhance"; image: Uint8Array; scale: EnhanceScale; engine?: EnhanceEngine };

/** Strict base64: canonical characters, correct padding, and a bounded length before decoding. */
export function decodeBase64(value: unknown, maxBytes: number): Uint8Array {
  if (typeof value !== "string" || value.length % 4 !== 0 ||
      value.length > Math.ceil(maxBytes * 4 / 3) + 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new TypeError("The picture must be PNG data encoded as base64.");
  }
  return new Uint8Array(Buffer.from(value, "base64"));
}

function requirePicture(value: unknown): Uint8Array {
  const bytes = decodeBase64(value, MAX_SOURCE_IMAGE_BYTES);
  if (bytes.byteLength > MAX_SOURCE_IMAGE_BYTES || !hasPngSignature(bytes)) {
    throw new TypeError("Upload a PNG picture up to 8 MB.");
  }
  const pixels = pngDimensions(bytes);
  if (pixels.width * pixels.height > 16_000_000) throw new TypeError("Picture exceeds 16 megapixels.");
  return bytes;
}

function pngDimensions(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16), height = view.getUint32(20);
  if (!width || !height || bytes[12] !== 73 || bytes[13] !== 72 || bytes[14] !== 68 || bytes[15] !== 82) {
    throw new TypeError("Invalid PNG dimensions.");
  }
  return { width, height };
}

function requirePrompt(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new TypeError("Describe what you want to create.");
  if (value.trim().length > MAX_PROMPT) throw new TypeError("Keep the description to 2,000 characters.");
  return value.trim();
}

function optionalPrompt(value: unknown, fallback: string): string {
  if (value === undefined || value === "") return fallback;
  return requirePrompt(value);
}

/** Validates a request body for exactly one mode. Throws TypeError with a message safe to show. */
export function normalizeJob(input: unknown): NormalizedJob {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Send a studio job.");
  const body = input as Record<string, unknown>;
  const mode = body.mode;
  if (typeof mode !== "string" || !MODES.includes(mode as Mode)) {
    throw new TypeError("Choose Text to picture, Picture to picture, Picture to video, or Enhance.");
  }
  switch (mode as Mode) {
    case "create": {
      if (body.image !== undefined) throw new TypeError("Text to picture does not take an input picture. Use Picture to picture instead.");
      const prompt = requirePrompt(body.prompt);
      const options = resolveImageOptions({ aspect: body.aspect, steps: body.steps, seed: body.seed });
      return { mode: "create", prompt, aspect: options.aspect, steps: options.steps, seed: options.seed };
    }
    case "transform": {
      const prompt = requirePrompt(body.prompt);
      const source = requirePicture(body.image);
      const options = resolveImageOptions({
        aspect: body.aspect, steps: body.steps, seed: body.seed, source, strength: body.strength,
      });
      return {
        mode: "transform", prompt, aspect: options.aspect, steps: options.steps, seed: options.seed,
        source, strength: options.strength ?? 0.6,
      };
    }
    case "animate": {
      const image = requirePicture(body.image);
      const prompt = optionalPrompt(body.prompt, DEFAULT_MOTION_PROMPT);
      const aspectRatio = body.aspectRatio === undefined ? "16:9" : body.aspectRatio;
      if (typeof aspectRatio !== "string" || !(VIDEO_ASPECTS as readonly string[]).includes(aspectRatio)) {
        throw new TypeError("Choose a video shape: 16:9, 9:16, or 1:1.");
      }
      let durationSeconds: number | undefined;
      if (body.durationSeconds !== undefined) {
        if (typeof body.durationSeconds !== "number" || !Number.isInteger(body.durationSeconds) ||
            body.durationSeconds < 1 || body.durationSeconds > 30) {
          throw new TypeError("Duration must be a whole number of seconds from 1 to 30.");
        }
        durationSeconds = body.durationSeconds;
      }
      if (body.allowRemote !== undefined && typeof body.allowRemote !== "boolean") {
        throw new TypeError("allowRemote must be true or false.");
      }
      if (body.engine !== undefined && !(VIDEO_ENGINES as readonly unknown[]).includes(body.engine)) throw new TypeError("Choose a video engine.");
      if (body.effect !== undefined && !(CAMERA_EFFECTS as readonly unknown[]).includes(body.effect)) throw new TypeError("Choose a camera effect.");
      if (body.engine === "ai" && (aspectRatio !== "16:9" || (durationSeconds !== undefined && durationSeconds !== 30))) {
        throw new TypeError("Local LTX currently produces 30-second landscape videos.");
      }
      return {
        mode: "animate", prompt, image, aspectRatio: aspectRatio as VideoAspect,
        durationSeconds, allowRemote: body.allowRemote === true,
        ...(body.engine !== undefined && { engine: body.engine as VideoEngine }),
        ...(body.effect !== undefined && { effect: body.effect as CameraEffect }),
      };
    }
    case "enhance": {
      const image = requirePicture(body.image);
      const scale = body.scale === undefined ? 2 : body.scale;
      if (!(ENHANCE_SCALES as readonly unknown[]).includes(scale)) throw new TypeError("Choose 2x or 4x.");
      const { width, height } = pngDimensions(image);
      if (width * height * (scale as number) ** 2 > 16_000_000) throw new TypeError("Choose a smaller PNG (maximum 16 megapixels after scaling).");
      if (body.engine !== undefined && body.engine !== "ai" && body.engine !== "resize") throw new TypeError("Choose an enhancement engine.");
      return { mode: "enhance", image, scale: scale as EnhanceScale, ...(body.engine !== undefined && { engine: body.engine as EnhanceEngine }) };
    }
  }
  throw new TypeError("Choose a studio mode.");
}
