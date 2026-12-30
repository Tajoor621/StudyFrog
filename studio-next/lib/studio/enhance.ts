/** Enhance = upscale with a local ESRGAN-family model in ComfyUI, then resample to 2x or 4x. */
import { ImageGenerationError } from "../services/image-generation";
import { runWorkflow, type Graph } from "./comfyui-client";

export const ENHANCE_SCALES = [2, 4] as const;
export type EnhanceScale = (typeof ENHANCE_SCALES)[number];
export const ENHANCE_OUTPUT_LIMIT = 40_000_000;
const DEFAULT_MODEL = "RealESRGAN_x4plus.pth";

export function upscaleGraph(uploadedName: string, scale: EnhanceScale, model: string): Graph {
  return {
    "1": { class_type: "LoadImage", inputs: { image: uploadedName, upload: "image" } },
    "2": { class_type: "UpscaleModelLoader", inputs: { model_name: model } },
    "3": { class_type: "ImageUpscaleWithModel", inputs: { upscale_model: ["2", 0], image: ["1", 0] } },
    // The model always upscales by 4. A 2x result is resampled down by half.
    "4": { class_type: "ImageScaleBy", inputs: { image: ["3", 0], upscale_method: "lanczos", scale_by: scale / 4 } },
    "5": { class_type: "PreviewImage", inputs: { images: ["4", 0] } },
  };
}

export async function enhanceImage(options: {
  env: Record<string, string | undefined>;
  source: Uint8Array;
  scale: EnhanceScale;
  signal: AbortSignal;
  request?: typeof fetch;
  pollMs?: number;
}): Promise<Uint8Array> {
  const model = options.env.ENHANCE_UPSCALE_MODEL ?? DEFAULT_MODEL;
  if (!/^[A-Za-z0-9_.-]{1,120}\.(?:pth|safetensors)$/.test(model)) throw new ImageGenerationError("unconfigured");
  return runWorkflow({
    env: options.env,
    signal: options.signal,
    uploads: [options.source],
    build: names => upscaleGraph(names[0], options.scale, model),
    outputNode: "5",
    outputLimit: ENHANCE_OUTPUT_LIMIT,
    request: options.request,
    pollMs: options.pollMs,
  });
}
