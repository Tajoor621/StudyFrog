# Study Frog Studio

One direction: a local AI studio for pictures and video.

| Mode | What it does | Engine |
|---|---|---|
| Text to picture | Describe a picture and generate it | ComfyUI, Stable Diffusion 1.5 or FLUX.1 Schnell (local) |
| Picture to picture | Change a PNG with a prompt and a change amount | ComfyUI, Stable Diffusion 1.5 or FLUX.1 Schnell (local) |
| Picture to video | Bring a PNG to life as a short video | FFmpeg camera motion, optional LTX AI runner, or a proxy you enable |
| Enhance | Upscale a PNG 2× or 4× | ComfyUI, Real-ESRGAN or non-AI Lanczos resizing (local) |

The page checks local model lists and FFmpeg encoder availability. Select an available engine; a configured compatible API still needs a successful job to verify it. Refresh status after starting an engine.

## Run it

**Recommended: [one-command local engine setup](FREE-SETUP.md)**, including verified SD 1.5 and Real-ESRGAN models, FFmpeg camera motion, and optional CUDA LTX. The page checks engine capabilities rather than treating a configured URL as proof of readiness.

```bash
npm ci
npm run dev          # http://localhost:3000
npm test             # unit and route tests (no GPU or network needed)
npm run build        # production build
```

Use Node 24 to match the project's runtime. Development runs on loopback; production and hosted mode intentionally refuse to start until a server-side authorization handler is implemented. GitHub Pages cannot host this Next.js server or its local engines.

The optional browser smoke test (`node tests/browser.cjs`) uses Playwright and mocked job responses to exercise the four-mode interface. It does not run the models.

## Engines and environment variables

Only loopback addresses (127.0.0.1 or [::1]) are accepted for local engines.

| Variable | Used by | Purpose |
|---|---|---|
| `IMAGE_COMFYUI_ORIGIN` | Create, Picture to picture, Enhance | Local ComfyUI, for example `http://127.0.0.1:8188` |
| `IMAGE_COMFYUI_TIMEOUT_MS` | All ComfyUI modes | Job timeout, 1000 to 1800000 ms (default 600000) |
| `ENHANCE_UPSCALE_MODEL` | Enhance | Model file in ComfyUI's `models/upscale_models`, default `RealESRGAN_x4plus.pth` |
| `VIDEO_LOCAL_ORIGIN` | Picture to video | Local video runner on loopback |
| `VIDEO_FREE_PROXY_ORIGIN` | Picture to video | Proxy used only when the user ticks "Allow a hosted video service" |
| `VIDEO_ENABLE_MOCK=1` | Development | Fake video output for UI work; never use in production |

## Privacy

- Pictures and prompts go only to the engines you configure. Nothing is sent to a hosted service unless you turn on the video proxy and tick the consent box for that job.
- Picture uploads are stored in ComfyUI's input folder under random names. The app does not delete them. Clean that folder yourself.
- Results live in the browser session only. Closing the tab clears the session library.

## Layout

- `app/page.tsx`: server entry. Reads which engines are configured and passes that to the app.
- `app/studio/studio-app.tsx`: the whole interface: mode rail, canvas, settings, and session library.
- `app/api/studio/jobs/route.ts`: the single job endpoint for all four modes.
- `lib/studio/`: mode definitions, job validation, the ComfyUI runner, Enhance, and the dispatcher.
- `lib/services/`: the FLUX image adapter and the video waterfall. These are reused by the new layer.

## Legacy routes

`app/api/image-studio` and `app/api/video-studio` are the previous endpoints. The new interface does not call them. They remain only because existing tests cover them. Delete them together with their tests when you are ready.

## Known limits

- Jobs run one at a time per server process. A second job returns 429 until the first finishes.
- Jobs are synchronous. The browser waits for the result; there is no background queue yet.
- Video quality, speed, and the LTX runner's 30-second length are not verified on your hardware here.
- Not implemented: speech, music, sound effects, inpainting, batches, upscaling video, saved history across sessions. See `lib/services/media-capabilities.ts`.
