import { comfyOrigin } from "./comfyui-client";
import { imageProfile, SD15_CHECKPOINT } from "../services/image-generation";
import { canRenderCamera } from "./cpu-media";

type Env = Readonly<Record<string, string | undefined>>;
export type EngineStatus = {
  image: "flux" | "sd15" | null;
  upscale: boolean;
  resize: boolean;
  camera: boolean;
  ltx: boolean;
  compatible: boolean;
};

export const EMPTY_STATUS: EngineStatus = { image: null, upscale: false, resize: false, camera: false, ltx: false, compatible: false };

function localUrl(value: string | undefined): URL | null {
  try {
    const url = new URL(value ?? "");
    if (!["http:", "https:"].includes(url.protocol) || !["127.0.0.1", "[::1]", "localhost"].includes(url.hostname) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return url;
  } catch { return null; }
}

async function getJson(url: URL, request: typeof fetch) {
  const response = await request(url, { signal: AbortSignal.timeout(3000), redirect: "error", cache: "no-store" });
  if (!response.ok || !response.body) throw new Error("Unavailable");
  const reader = response.body.getReader();
  const decoder = new TextDecoder(); let text = "", size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1_000_000) { await reader.cancel(); throw new Error("Oversized status"); }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally { reader.releaseLock(); }
}

export async function probeEngines(env: Env, request: typeof fetch = fetch, cameraCheck = canRenderCamera): Promise<EngineStatus> {
  const status = { ...EMPTY_STATUS, resize: true };
  const camera = cameraCheck().catch(() => false);
  const base = (() => { try { return comfyOrigin(env); } catch { return null; } })();
  const modelReady = async (node: string, fields: Record<string, string>) => {
    if (!base) return false;
    try {
      const obj = await getJson(new URL("/object_info/" + node, base), request);
      const required = obj?.[node]?.input?.required;
      return Object.entries(fields).every(([field, name]) => {
        // ComfyUI exposes legacy combo lists or the newer COMBO/options form.
        const definition = required?.[field];
        const choices = Array.isArray(definition?.[0]) ? definition[0] : definition?.[0] === "COMBO" ? definition[1]?.options : null;
        return Array.isArray(choices) && choices.includes(name);
      });
    } catch { return false; }
  };
  const profile = imageProfile(env);
  const image = profile === "sd15"
    ? modelReady("CheckpointLoaderSimple", { ckpt_name: SD15_CHECKPOINT })
    : Promise.all([
        modelReady("UNETLoader", { unet_name: "flux1-schnell.safetensors" }),
        modelReady("DualCLIPLoader", { clip_name1: "clip_l.safetensors", clip_name2: "t5xxl_fp8_e4m3fn.safetensors" }),
        modelReady("VAELoader", { vae_name: "ae.safetensors" }),
      ]).then(results => results.every(Boolean));
  const upscale = modelReady("UpscaleModelLoader", { model_name: env.ENHANCE_UPSCALE_MODEL ?? "RealESRGAN_x4plus.pth" });
  const video = localUrl(env.VIDEO_LOCAL_ORIGIN);
  const ltx = video && env.VIDEO_LOCAL_KIND === "studyfrog-ltx"
    ? getJson(new URL("/engine/health", video), request).then(value => value.motion_configured === true).catch(() => false)
    : Promise.resolve(false);
  // Compatible providers have no standardized health endpoint. Mark only configured, never claim inference verified.
  status.compatible = Boolean(
    (video && (!env.VIDEO_LOCAL_KIND || env.VIDEO_LOCAL_KIND === "compatible") && env.VIDEO_LOCAL_MODEL) ||
    (env.VIDEO_FREE_PROXY_ORIGIN && env.VIDEO_FREE_PROXY_MODEL)
  );
  const [hasImage, hasUpscale, hasLtx, hasCamera] = await Promise.all([image, upscale, ltx, camera]);
  status.image = hasImage ? profile : null;
  status.upscale = hasUpscale;
  status.ltx = hasLtx;
  status.camera = hasCamera;
  return status;
}
