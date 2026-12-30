/**
 * Single source of truth for what Creative Studio can do, and what it cannot yet.
 * "available" means code exists in this repository and its tests run. It does not
 * mean the model quality or hardware speed has been verified.
 */
export type MediaStatus =
  | "available"          // implemented; needs only the local runner or provider it names
  | "requires-setup"     // implemented, but needs a paid, hosted, or account-level service
  | "planned";           // not implemented; no code path exists

export type MediaCapability = {
  id: string;
  category: "image" | "video" | "audio" | "workflow";
  feature: string;
  status: MediaStatus;
  backend: string | null;  // the adapter or runner that serves it, or null when planned
  note: string;
};

export const MEDIA_CAPABILITIES: readonly MediaCapability[] = [
  { id: "image.text-to-image", category: "image", feature: "Text to image", status: "available", backend: "ComfyUI Stable Diffusion 1.5 or FLUX.1 Schnell (local)", note: "Setup installs a verified SD 1.5 checkpoint; FLUX is an optional manual profile." },
  { id: "image.size", category: "image", feature: "Aspect presets (1:1, 16:9, 9:16, 4:3)", status: "available", backend: "ComfyUI Stable Diffusion 1.5 or FLUX.1 Schnell (local)", note: "Preset sizes depend on the selected image model." },
  { id: "image.steps", category: "image", feature: "Sampling steps (1 to 8)", status: "available", backend: "ComfyUI Stable Diffusion 1.5 or FLUX.1 Schnell (local)", note: "Default quality level 4. SD 1.5 maps levels 1–8 to 12–40 sampler steps; Schnell uses 1–8 steps." },
  { id: "image.seed", category: "image", feature: "Seed for reproducible results", status: "available", backend: "ComfyUI Stable Diffusion 1.5 or FLUX.1 Schnell (local)", note: "The seed is returned in the X-StudyForge-Seed header. Same prompt, seed, size, and steps should give the same image on the same model build." },
  { id: "image.image-to-image", category: "image", feature: "Image to image with strength (0.05 to 1)", status: "available", backend: "ComfyUI Stable Diffusion 1.5 or FLUX.1 Schnell (local)", note: "Source PNG is uploaded to ComfyUI's input folder, which this adapter does not clean up." },
  { id: "image.negative-prompt", category: "image", feature: "Negative prompt", status: "planned", backend: null, note: "FLUX.1 Schnell does not use a negative prompt in this workflow." },
  { id: "image.batch", category: "image", feature: "Batch of several images per request", status: "planned", backend: null, note: "Generate one image per request; repeat the request for more." },
  { id: "image.upscale", category: "image", feature: "Upscaling to larger sizes", status: "available", backend: "ComfyUI ESRGAN-family model (local)", note: "The Enhance mode upscales a PNG 2x or 4x using a configured 4x model." },
  { id: "image.inpaint", category: "image", feature: "Inpainting with a mask", status: "planned", backend: null, note: "Needs a mask-aware workflow and UI." },
  { id: "video.text-to-video", category: "video", feature: "Text to video", status: "available", backend: "Free proxy, local runner, or StudyFrog LTX", note: "Legacy API only; the four-mode UI does not expose text-to-video. Remote providers need explicit consent." },
  { id: "video.image-to-video", category: "video", feature: "Image to video", status: "available", backend: "Local FFmpeg, StudyFrog LTX, or compatible provider", note: "FFmpeg creates camera motion; CUDA LTX creates AI subject motion in 16:9." },
  { id: "video.duration", category: "video", feature: "Duration control (1 to 30 seconds)", status: "available", backend: "FFmpeg, LTX (30 s fixed) or a compatible provider", note: "Camera videos support 1–30 seconds. LTX is fixed at 30 seconds." },
  { id: "video.extension", category: "video", feature: "Video extension by chained clips", status: "available", backend: "Browser FFmpeg.wasm stitching", note: "Legacy utility only; the four-mode UI does not expose clip stitching. Continuity is not guaranteed." },
  { id: "video.first-last-frame", category: "video", feature: "First and last frame control", status: "planned", backend: null, note: "No provider adapter accepts an end frame." },
  { id: "video.upscale", category: "video", feature: "Video upscaling", status: "planned", backend: null, note: "No upscaler is configured." },
  { id: "video.lip-sync", category: "video", feature: "Lip sync to audio", status: "planned", backend: null, note: "No audio pipeline exists." },
  { id: "audio.speech", category: "audio", feature: "Text to speech", status: "planned", backend: null, note: "No speech adapter exists." },
  { id: "audio.music", category: "audio", feature: "Music generation", status: "planned", backend: null, note: "No music adapter exists." },
  { id: "audio.sfx", category: "audio", feature: "Sound effects", status: "planned", backend: null, note: "No sound-effect adapter exists." },
  { id: "workflow.download", category: "workflow", feature: "Download results", status: "available", backend: "Client", note: "Pictures can be downloaded; video results open in a new tab for viewing or saving." },
  { id: "workflow.share", category: "workflow", feature: "Share videos to Community", status: "requires-setup", backend: "Supabase", note: "Legacy API only; Community is no longer shown. Sharing requires Supabase and an approved media origin." },
  { id: "workflow.history", category: "workflow", feature: "Saved history and gallery", status: "planned", backend: null, note: "Results are not persisted between sessions." },
];

export function capabilitiesWithStatus(status: MediaStatus): MediaCapability[] {
  return MEDIA_CAPABILITIES.filter(item => item.status === status);
}
