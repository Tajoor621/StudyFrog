# $0 setup

Everything in this list runs on your own computer, so the software costs nothing. Hardware and electricity are yours.

## Why no API keys are needed

Create, Picture to picture, and Enhance use models that run locally through ComfyUI. Picture to video uses a local runner. None of these calls a hosted API, so there is nothing to sign up for and no key to store.

## Steps

1. Install Node 24 and run `npm ci`.
2. Install ComfyUI and put the FLUX.1 Schnell files in its model folders (`unet`, `clip`, `vae`). Check each model's license before you use it commercially.
3. Put an upscaler model such as `RealESRGAN_x4plus.pth` in ComfyUI's `models/upscale_models` folder.
4. Copy `.env.example` to `.env.local` and set `IMAGE_COMFYUI_ORIGIN` to your ComfyUI address.
5. Run `npm run dev` and open http://localhost:3000.

## Hosted options (optional, usually paid or limited)

If you want a hosted provider, the code has a proxy slot (`VIDEO_FREE_PROXY_ORIGIN`). It is off by default and only used when a user ticks the consent box. Free tiers change often. Check each provider's current pricing page before you rely on one. Store any key you create only in `.env.local` or your host's secret manager. Never put it in the repository.

## Things I could not verify

- Whether FLUX, the upscaler, and the video model run at acceptable speed on your hardware.
- Current free-tier limits of any hosted provider.
- Performance of the whole app in a real browser.
