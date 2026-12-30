# Study Frog Studio — free local engines

The AI engines run on your computer, not GitHub Pages. The public PWA includes all four controls and genuine on-device resizing and camera recording. There are no paid API keys, subscription, or inference charges. Your own hardware, storage, internet connection for the installation, and electricity are required. Model quality and processing time depend on hardware.

## Install once

Install Git, **Python 3.11 or 3.12**, **Node.js 24**, and FFmpeg (including libx264 and ffprobe). For example, on Windows use `winget install Gyan.FFmpeg`, on macOS use `brew install ffmpeg`, or on Debian/Ubuntu use `sudo apt install ffmpeg`. Restart the terminal after installing tools.

Read the [Stable Diffusion model license](https://huggingface.co/Comfy-Org/stable-diffusion-1.5) and [Real-ESRGAN license](https://github.com/xinntao/Real-ESRGAN). After reviewing the terms, run from this directory:

```bash
python scripts/local-studio.py setup --accept-model-licenses
python scripts/local-studio.py start
```

Open **http://127.0.0.1:3000**. Wait for the engine status to show the installed image model. Keep the terminal running. Press Ctrl+C to stop. The launcher chooses CUDA, Apple Silicon or CPU automatically; use `--device cpu`, `--device cuda` (NVIDIA driver supporting CUDA 12.8), or `--device mps` to override at setup.

Setup installs pinned ComfyUI, PyTorch, the ~2.13 GB SD 1.5 checkpoint and ~67 MB Real-ESRGAN weights. Both checkpoints are SHA-256 checked. Everything is kept under the ignored `.local-engines/` folder. At least 10 GB free disk and 8–16 GB RAM are advisable, more for fast generation. After successful setup, model inference is local and can run offline. Do not commit weights, private images or credentials.

## Four modes

| Mode | Engine | Result |
|---|---|---|
| Text to picture | SD 1.5, local ComfyUI | Prompt-conditioned PNG, reproducible seed and aspect |
| Picture to picture | SD 1.5, local ComfyUI | Uploaded PNG, prompt, denoise strength |
| Picture to video | FFmpeg camera motion | Real H.264 MP4 with zoom/pan, 1–30 s, landscape/portrait/square. **Not generative AI subject motion.** |
| Enhance | Real-ESRGAN | Neural 2× or 4× PNG; optional CPU Lanczos resampling clearly labeled non-AI |

SD 1.5 is an older lightweight diffusion model. Quality levels 1–8 correspond to 12–40 denoising steps. SD 1.5 images are 512×512, 640×360, 360×640 or 576×432; the original FLUX profile retains its larger presets. CPU inference may take minutes. PNG inputs are limited to 8 MB and 16 megapixels; JPEG/WebP inputs are converted to PNG in the browser. Enhancement output is capped at 16 megapixels.

## Use the public PWA on iPhone or iPad

Open [Study Frog AI Studio](https://tajoor621.github.io/StudyFrog/#ai-studio) in Safari. To install it, use Share → **Add to Home Screen**. AI Studio is the default PWA landing view; the existing offline canvas remains available under Study Canvas. The browser can resize pictures and record pan/zoom video entirely on the device. Browser video encoding uses feature detection (MP4 preferred, WebM if supported); if recording is unavailable, choose the computer FFmpeg option. Keep the app visible and the screen awake during recording. Use Download or, when the browser supports file sharing, Share / Save to Files. Neither browser operation is neural enhancement or AI motion.

For genuine text-to-picture, picture-to-picture, Real-ESRGAN or LTX, pair the PWA with your own computer. No paid AI API is required. For personal use, [Tailscale has a free plan](https://tailscale.com/pricing); review its eligibility and terms. Install Tailscale on your computer and iPhone/iPad, sign in to the same private tailnet, enable its private network on the phone and enable HTTPS certificates/MagicDNS. Follow [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) to obtain the exact computer hostname, such as `computer.your-tailnet.ts.net`.

After the one-time model setup above, run these commands from `studio-next/` on the computer (replace the example hostname):

```bash
python scripts/local-studio.py start --pwa-host computer.your-tailnet.ts.net
```

In another terminal on that computer:

```bash
tailscale serve --bg 8767
tailscale serve status
python scripts/local-studio.py pwa-code
```

In the **public Study Frog AI Studio** PWA, open **Private AI engines**. Enter the private HTTPS address shown by `tailscale serve status` and the pairing code. Tap Connect. The app checks actual model availability; unsupported modes remain disabled. The code is only held in the browser's current memory; re-enter it after a full reload. On iOS, allow access to your private network if the browser prompts. **Never** use Tailscale Funnel, public port forwarding or expose the Next.js development server directly. Restrict the tailnet to your devices. The gateway permits only the public Study Frog origin and the two authenticated Studio routes; the computer's Next.js engine remains loopback-only. Rotating the code: stop the launcher, remove `.local-engines/pwa-pairing-code.txt`, restart with `--pwa-host` and retrieve the new code. Never commit the pairing code.

The PWA sends source pictures/prompts only for explicitly submitted computer jobs. The computer must stay online; local AI inference may take minutes. The app keeps results in memory until downloaded/shared, and stopping the phone's wait does not guarantee that a computer job has cancelled. No public backend or free hosted GPU is implied. Real hardware iOS/Tailscale interoperability is not yet verified; automated tests use Chrome at an iPhone-size viewport, an authenticated loopback gateway and controlled AI responses. The local computer engines have separate real-model smoke tests.

## Optional real AI picture-to-video (CUDA only)

To animate subjects using a motion prompt (instead of camera framing), read the [LTX model card and license](https://huggingface.co/Lightricks/LTX-Video-0.9.5). Use an NVIDIA CUDA GPU with sufficient VRAM, RAM and disk (the model repository alone is roughly 26 GB; allow substantial additional space for Python dependencies). Run:

```bash
python scripts/local-studio.py setup --device cuda --with-ltx --accept-model-licenses
python scripts/local-studio.py start
```

The launcher installs the existing Study Frog native motion engine and bridge in a separate environment, checks that CUDA is available, downloads the LTX Diffusers components, starts both on loopback ports 8765 and 8766, and generates a random private bearer token for the process. Choose **AI subject motion (LTX, CUDA)**. The current native renderer supports 30 seconds at 16:9, output upscaled to 1920×1080; native generation is 768×448. It may take a long time; it does not silently switch to camera mode, mock clips or paid endpoints.

## Verify real results

While Studio is running, in a second terminal:

```bash
npm run test:engines
npm run test:engines -- --ltx  # only when CUDA/LTX has been installed
```

This sends real jobs to all four modes and checks decoded PNG dimensions and MP4 metadata, writing evidence into ignored `.local-engines/evidence/`. The automated CI tests also exercise **actual local FFmpeg and Lanczos output** without model downloads; ComfyUI graph/transport and LTX adapter tests use controlled protocol fixtures. No CI GPU is billed or assumed.

Existing manual FLUX installs remain supported: copy `.env.example` to `.env.local`, choose `IMAGE_COMFYUI_PROFILE=flux`, install the [FLUX.1 Schnell model](https://huggingface.co/black-forest-labs/FLUX.1-schnell) and compatible CLIP/T5/VAE files described in IMAGE-STUDIO.md, and start ComfyUI and `npm run dev` manually. Set the optional trusted video provider explicitly if needed. The standard launcher deliberately disables remote providers and mocks.
