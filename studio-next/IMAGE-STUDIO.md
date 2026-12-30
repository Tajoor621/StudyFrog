# Image Studio

**New:** the default free launcher installs a checked Stable Diffusion 1.5 checkpoint for lower-memory systems. See [FREE-SETUP.md](FREE-SETUP.md). This guide describes the optional original FLUX profile; use `IMAGE_COMFYUI_PROFILE=flux` for it.

Image Studio is available in the local [Creative Studio](README.md). See [Video Extension](VIDEO-EXTENSION.md) for its encoder details.

## Run FLUX locally

Open Generative AI is MIT-licensed, but its upstream image generation requires a Muapi API key. This package uses [ComfyUI's local FLUX.1 Schnell workflow](https://comfyanonymous.github.io/ComfyUI_examples/flux/) instead. FLUX.1 Schnell's published model weights use Apache 2.0. No API key or paid image fallback is configured. Kling Image is not offered because there is no verified local runner for it in this package.

1. Install [ComfyUI](https://github.com/Comfy-Org/ComfyUI) and obtain the model files from the official FLUX example. Use the following filenames:
   - `models/diffusion_models/flux1-schnell.safetensors` (ComfyUI also accepts its legacy `models/unet/` directory)
   - `models/text_encoders/clip_l.safetensors`
   - `models/text_encoders/t5xxl_fp8_e4m3fn.safetensors`
   - `models/vae/ae.safetensors`
2. Start ComfyUI on `127.0.0.1:8188`, using compatible local hardware. For a standard Python checkout: `python main.py --listen 127.0.0.1 --port 8188 --disable-metadata`. The metadata option keeps the prompt out of generated PNG metadata. The model needs an initial download and enough memory to load. No runtime downloads are performed by the adapter.
3. In the Next.js server's `.env.local`, set `IMAGE_COMFYUI_ORIGIN=http://127.0.0.1:8188`. Optional: `IMAGE_COMFYUI_TIMEOUT_MS=600000`.
4. Open `/video-studio` and choose **Image Studio → Generate with FLUX.1 Schnell**. Click **Use for Image-to-Video** to switch tabs, enable image input, and select the generated PNG. Enter a separate motion prompt and submit when ready. The handoff does not send anything to the video provider until you press **Generate Video**.

The adapter submits only its built-in workflows, polls the job, and returns one bounded PNG.

## Controls

- **Size**: 1:1 (768 × 768), 16:9 (1024 × 576), 9:16 (576 × 1024), or 4:3 (1024 × 768). Every size is a multiple of 16 pixels, as FLUX requires.
- **Steps**: 1 to 8, default 4. FLUX.1 Schnell is distilled for few steps, so more steps mostly add time.
- **Seed**: leave empty for a random seed, or enter a whole number from 0 to 4294967295. The seed used is returned in the `X-StudyForge-Seed` response header and shown under the preview. The same prompt, seed, size, and steps should reproduce the image on the same model build.
- **Start from your PNG**: choose a PNG of 8 MB or less and set the change amount from 0.05 to 1. Lower values keep more of your image. The strength is refused if no source image is given.

## Privacy of source images

Image-to-image uploads your PNG to ComfyUI's input folder on your computer under a random name such as `studyfrog-src-<uuid>.png`. ComfyUI keeps that file. The adapter does not delete it, because ComfyUI's API has no delete call for uploads. Remove files from that folder yourself if you do not want to keep them. Nothing is sent to a remote service.

The API accepts a source image only if the `"source"` field appears within the first 16 KB of the request body. Put it early in the JSON object.

## Capability map

`lib/services/media-capabilities.ts` lists every media feature this studio covers, with its real status: available, requires setup, or planned. Use it to check what is implemented before you promise a feature to someone else. ComfyUI writes temporary previews on the computer. The **Stop waiting** button cancels browser/server polling; a job already submitted to ComfyUI can continue. Use the ComfyUI queue controls to stop it if needed. The included API only handles same-origin loopback dashboard requests. The ordinary hosted deployment integration still requires the actual app's session and permission checks. The existing video provider choices and opt-in remote consent remain unchanged.

## Verification

Run `node --experimental-transform-types --test tests/*.test.mjs` with Node 24. Tests exercise the request, job polling, binary PNG output, cancellation and validation with a simulated ComfyUI server. For a live check, start ComfyUI with the model weights, generate an image, and verify that the Video Studio tab shows the generated thumbnail and filename before submitting to a video runner.
