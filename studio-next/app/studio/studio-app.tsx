"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { MODE_INFO, MODES, type Mode } from "../../lib/studio/modes";
import type { EngineStatus } from "../../lib/studio/engine-status";
import type { CameraEffect, EnhanceEngine, VideoEngine } from "../../lib/studio/jobs";
import { fileToBase64, preparePicture, submitStudioJob } from "./studio-client";

const IMAGE_ASPECTS = [
  { value: "1:1", label: "Square · 768 × 768" },
  { value: "16:9", label: "Landscape · 1024 × 576" },
  { value: "9:16", label: "Portrait · 576 × 1024" },
  { value: "4:3", label: "Standard · 1024 × 768" },
] as const;
const SD15_LABELS: Record<ImageAspect, string> = {
  "1:1": "Square · 512 × 512", "16:9": "Landscape · 640 × 360",
  "9:16": "Portrait · 360 × 640", "4:3": "Standard · 576 × 432",
};
const VIDEO_ASPECTS = ["16:9", "9:16", "1:1"] as const;
type ImageAspect = (typeof IMAGE_ASPECTS)[number]["value"];
type VideoAspect = (typeof VIDEO_ASPECTS)[number];

type Result = {
  id: string;
  mode: Mode;
  kind: "picture" | "video";
  url: string;
  file?: File;
  seed?: number;
  provider?: string;
};

const FLOW: Readonly<Record<Mode, string>> = {
  create: "Text → Picture",
  transform: "Picture → Picture",
  animate: "Picture → Video",
  enhance: "Picture → Higher resolution",
};

const button = "min-h-11 rounded-lg border border-border px-4 text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
const primary = "min-h-12 w-full rounded-lg bg-primary px-4 text-base font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
const field = "min-h-11 w-full rounded-lg border border-input bg-background p-2 text-sm focus-visible:outline-2 focus-visible:outline-ring";
const label = "block text-sm font-medium";

export default function StudioApp() {
  const [engines, setEngines] = useState<EngineStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [videoEngine, setVideoEngine] = useState<VideoEngine>("camera");
  const [enhanceEngine, setEnhanceEngine] = useState<EnhanceEngine>("resize");
  const [effect, setEffect] = useState<CameraEffect>("push-in");
  const resultsRef = useRef<string[]>([]);
  const firstProbe = useRef(true);
  async function refreshEngines(signal?: AbortSignal) {
    setChecking(true);
    try {
      const response = await fetch("/api/studio/status", { method: "POST", headers: { "X-StudyForge-Studio": "1" }, signal });
      if (!response.ok) throw new Error("Engine status unavailable");
      const value: EngineStatus = await response.json();
      if (signal?.aborted) return;
      setEngines(value);
      if (firstProbe.current) {
        firstProbe.current = false;
        setVideoEngine(value.ltx ? "ai" : value.camera ? "camera" : value.compatible ? "compatible" : "camera");
        setEnhanceEngine(value.upscale ? "ai" : "resize");
      }
    } catch {
      if (!signal?.aborted) setEngines(null);
    } finally { if (!signal?.aborted) setChecking(false); }
  }
  useEffect(() => {
    const controller = new AbortController();
    void refreshEngines(controller.signal);
    return () => { controller.abort(); resultsRef.current.forEach(url => URL.revokeObjectURL(url)); };
  }, []);
  const [mode, setMode] = useState<Mode>("create");
  const [prompt, setPrompt] = useState("");
  const [imageAspect, setImageAspect] = useState<ImageAspect>("1:1");
  const [videoAspect, setVideoAspect] = useState<VideoAspect>("16:9");
  const [steps, setSteps] = useState(4);
  const [seed, setSeed] = useState("");
  const [strength, setStrength] = useState(0.6);
  const [scale, setScale] = useState<2 | 4>(2);
  const [duration, setDuration] = useState("");
  const [allowRemote, setAllowRemote] = useState(false);
  const [source, setSource] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const sourceVersion = useRef(0);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState<Result | null>(null);
  const [library, setLibrary] = useState<Result[]>([]);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);
  const sourceUrl = source?.url;
  useEffect(() => () => { if (sourceUrl) URL.revokeObjectURL(sourceUrl); }, [sourceUrl]);

  const info = MODE_INFO[mode];
  const needsPicture = mode !== "create";
  const needsPrompt = mode === "create" || mode === "transform";
  const available: Record<Mode, boolean> = {
    create: !!engines?.image, transform: !!engines?.image,
    enhance: !!(engines?.upscale || engines?.resize),
    animate: !!(engines?.camera || engines?.ltx || engines?.compatible),
  };
  const ready = mode === "animate" ? !!(videoEngine === "camera" ? engines?.camera : videoEngine === "ai" ? engines?.ltx : engines?.compatible)
    : mode === "enhance" ? !!(enhanceEngine === "ai" ? engines?.upscale : engines?.resize) : available[mode];

  async function chooseSource(file: File | undefined) {
    const revision = ++sourceVersion.current;
    setError("");
    if (!file) { setSource(null); setPreparing(false); return; }
    setPreparing(true);
    setSource(null);
    try {
      const png = await preparePicture(file);
      if (revision === sourceVersion.current) setSource({ file: png, url: URL.createObjectURL(png) });
    } catch (failure) {
      if (revision === sourceVersion.current) setError(failure instanceof Error ? failure.message : "Could not read picture.");
    } finally { if (revision === sourceVersion.current) setPreparing(false); }
  }

  function useAsSource(result: Result) {
    if (!result.file || result.kind !== "picture") return;
    void chooseSource(result.file);
  }

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || busy || preparing || !ready) return;
    setError("");
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    const body: Record<string, unknown> = { mode };
    try {
      if (needsPrompt) body.prompt = prompt;
      if (mode === "animate" && videoEngine !== "camera" && prompt.trim()) body.prompt = prompt.trim();
      if (needsPicture) {
        if (!source) throw new Error("Choose a PNG picture first.");
        body.image = await fileToBase64(source.file);
        controller.signal.throwIfAborted();
      }
      if (mode === "create" || mode === "transform") {
        body.aspect = imageAspect;
        body.steps = steps;
        if (seed.trim() !== "") body.seed = Number(seed);
      }
      if (mode === "transform") body.strength = strength;
      if (mode === "animate") {
        body.engine = videoEngine;
        body.aspectRatio = videoEngine === "ai" ? "16:9" : videoAspect;
        if (videoEngine === "ai") body.durationSeconds = 30;
        else if (duration.trim() !== "") body.durationSeconds = Number(duration);
        body.allowRemote = videoEngine === "compatible" && allowRemote;
        if (videoEngine === "camera") body.effect = effect;
      }
      if (mode === "enhance") { body.scale = scale; body.engine = enhanceEngine; }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Check the form and try again.");
      request.current = null; setBusy(false);
      return;
    }
    try {
      const outcome = await submitStudioJob(body, controller.signal);
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const result: Result = outcome.kind === "picture"
        ? { id, mode, kind: "picture", url: URL.createObjectURL(outcome.blob),
            file: new File([outcome.blob], `studyfrog-${mode}-${id.slice(0, 8)}.png`, { type: "image/png" }),
            seed: outcome.seed }
        : { id, mode, kind: "video", url: outcome.videoUrl, provider: outcome.provider,
            ...(outcome.blob && { file: new File([outcome.blob], `studyfrog-video-${id.slice(0, 8)}.mp4`, { type: "video/mp4" }) }) };
      if (result.url.startsWith("blob:")) resultsRef.current.push(result.url);
      // Session holds at most 24 results and releases older object URLs.
      while (resultsRef.current.length > 24) URL.revokeObjectURL(resultsRef.current.shift()!);
      setCurrent(result);
      setLibrary(list => [result, ...list].slice(0, 24));
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Generation failed. Try again.");
    } finally {
      request.current = null;
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-border px-4 py-5 sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">Study Frog Studio</p>
        <h1 className="mt-1 font-serif text-3xl tracking-tight sm:text-4xl" style={{ fontFamily: "Iowan Old Style, Palatino Linotype, Georgia, serif" }}>
          Make pictures and video on your own computer
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Local AI where installed, with lightweight camera motion and resizing options. No paid API is required.
        </p>
        <button type="button" className={button + " mt-3"} disabled={checking} onClick={() => void refreshEngines()}>
          {checking ? "Checking engines…" : "Refresh engine status"}
        </button>
        <span className="ml-2 text-xs text-muted-foreground">{engines ? (engines.image ? (engines.image === "sd15" ? "Stable Diffusion 1.5" : "FLUX.1 Schnell") + " model detected" : "Image model not detected") : "Engine status unavailable"}</span>
      </header>

      <div className="grid gap-6 p-4 sm:p-8 lg:grid-cols-[15rem_minmax(0,1fr)_22rem]">
        <nav aria-label="Studio modes" className="space-y-2">
          {MODES.map(item => (
            <button key={item} type="button" aria-pressed={mode === item} onClick={() => { setMode(item); setError(""); }}
              className={`w-full rounded-xl border p-4 text-left focus-visible:outline-2 focus-visible:outline-ring ${mode === item ? "border-primary bg-card" : "border-border hover:bg-muted"}`}>
              <span className="block text-sm font-semibold">{MODE_INFO[item].label}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{FLOW[item]}</span>
              {!available[item] && <span className="mt-2 block text-xs text-destructive">Engine not set up</span>}
            </button>
          ))}
        </nav>

        <main aria-labelledby="mode-title" className="min-w-0 space-y-4">
          <div>
            <h2 id="mode-title" className="text-xl font-semibold">{info.label}</h2>
            <p className="text-sm text-muted-foreground">{info.summary}</p>
          </div>

          <section aria-label="Result" className="grid min-h-[22rem] place-items-center overflow-hidden rounded-2xl border border-border bg-card p-4">
            {current ? (
              current.kind === "picture"
                ? /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={current.url} alt="Generated picture" className="max-h-[65vh] w-full object-contain" />
                : <video src={current.url} controls playsInline preload="metadata" aria-label="Generated video" className="max-h-[65vh] w-full bg-black object-contain" />
            ) : (
              <div className="max-w-md space-y-3 text-center text-sm text-muted-foreground">
                <p className="font-semibold text-foreground">{FLOW[mode]}</p>
                <p>{needsPicture ? "Choose a PNG picture in Job settings, then run the job. Your result appears here." : "Describe the picture in Job settings and run the job. Your result appears here."}</p>
              </div>
            )}
          </section>

          {current && (
            <div className="flex flex-wrap items-center gap-2">
              <a href={current.url} download={current.file?.name}
                target={current.kind === "video" && !current.file ? "_blank" : undefined} rel="noopener noreferrer" className={button + " inline-flex items-center"}>
                {current.kind === "picture" ? "Download picture" : current.file ? "Download video" : "Open video"}
              </a>
              {current.kind === "picture" && current.seed !== undefined && (
                <span className="text-sm text-muted-foreground">Seed {current.seed}. Enter it with the same settings to repeat this picture.</span>
              )}
              {current.kind === "video" && <span className="text-sm text-muted-foreground">Made by {current.provider}.</span>}
            </div>
          )}

          {current?.kind === "picture" && (
            <div className="flex flex-wrap gap-2" aria-label="Continue with this picture">
              {(["transform", "animate", "enhance"] as const).filter(next => next !== mode).map(next => (
                <button key={next} type="button" className={button} onClick={() => { setMode(next); useAsSource(current); }}>
                  Continue in {MODE_INFO[next].label}
                </button>
              ))}
            </div>
          )}

          {library.length > 0 && (
            <section aria-label="Session library" className="space-y-2">
              <h3 className="text-sm font-semibold">This session</h3>
              <ul className="flex gap-3 overflow-x-auto pb-2">
                {library.map(item => (
                  <li key={item.id}>
                    <button type="button" onClick={() => setCurrent(item)} aria-label={`${MODE_INFO[item.mode].label} result`}
                      className={`block h-24 w-24 overflow-hidden rounded-lg border focus-visible:outline-2 focus-visible:outline-ring ${current?.id === item.id ? "border-primary" : "border-border"}`}>
                      {item.kind === "picture"
                        ? /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={item.url} alt="" className="h-full w-full object-cover" />
                        : <span className="grid h-full place-items-center bg-muted text-xs">Video</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </main>

        <form onSubmit={run} aria-label="Job settings" className="space-y-4 rounded-2xl border border-border bg-card p-5 text-card-foreground lg:sticky lg:top-6 lg:self-start">
          {!ready && <p role="note" className="rounded-lg border border-border p-3 text-sm">{setupText(mode)}</p>}

          {needsPicture && <>
            <label htmlFor="studio-picture" className={label}>Your picture (PNG, JPEG or WebP, 8 MB max)</label>
            <input id="studio-picture" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy || preparing} className="block w-full text-sm"
              onChange={event => void chooseSource(event.target.files?.[0])} />
            {source && <img src={source.url} alt="Your picture" className="max-h-44 w-full rounded-lg object-contain" />}
          </>}

          {needsPrompt && <>
            <label htmlFor="studio-prompt" className={label}>{mode === "create" ? "Describe the picture" : "Describe the change"}</label>
            <textarea id="studio-prompt" required rows={4} maxLength={2000} value={prompt} disabled={busy}
              placeholder={mode === "create" ? "A tree frog on a wet leaf, morning light" : "Turn it into a pastel watercolour"}
              onChange={event => setPrompt(event.target.value)}
              className="w-full resize-y rounded-lg border border-input bg-background p-3 text-sm focus-visible:outline-2 focus-visible:outline-ring" />
          </>}

          {(mode === "create" || mode === "transform") && <>
            <label htmlFor="studio-aspect" className={label}>Size</label>
            <select id="studio-aspect" value={imageAspect} disabled={busy} className={field}
              onChange={event => setImageAspect(event.target.value as ImageAspect)}>
              {IMAGE_ASPECTS.map(option => <option key={option.value} value={option.value}>{engines?.image === "sd15" ? SD15_LABELS[option.value] : option.label}</option>)}
            </select>
            <label htmlFor="studio-steps" className={label}>{engines?.image === "sd15" ? "Quality level (12–40 denoising steps)" : "Quality steps (1 to 8)"}</label>
            <input id="studio-steps" type="number" min={1} max={8} step={1} value={steps} disabled={busy} className={field}
              onChange={event => setSteps(Number(event.target.value))} />
            <label htmlFor="studio-seed" className={label}>Seed (optional)</label>
            <input id="studio-seed" type="number" min={0} max={4294967295} placeholder="Random" value={seed} disabled={busy} className={field}
              onChange={event => setSeed(event.target.value)} />
          </>}

          {mode === "transform" && <>
            <label htmlFor="studio-strength" className={label}>Change amount: {strength.toFixed(2)}</label>
            <input id="studio-strength" type="range" min={0.05} max={1} step={0.05} value={strength} disabled={busy}
              onChange={event => setStrength(Number(event.target.value))} className="w-full" />
            <p className="text-xs text-muted-foreground">Lower keeps more of your picture. Higher follows the prompt more closely.</p>
          </>}

          {mode === "animate" && <>
            <label htmlFor="studio-video-engine" className={label}>Video engine</label>
            <select id="studio-video-engine" value={videoEngine} disabled={busy} className={field} onChange={event => setVideoEngine(event.target.value as VideoEngine)}>
              <option value="camera">Local camera motion (FFmpeg){engines?.camera ? "" : " — missing"}</option>
              <option value="ai">AI subject motion (LTX, CUDA){engines?.ltx ? "" : " — missing"}</option>
              <option value="compatible">Configured compatible provider{engines?.compatible ? "" : " — missing"}</option>
            </select>
            {videoEngine === "camera" ? <>
              <p className="text-xs text-muted-foreground">Renders a real MP4 by moving the camera over your picture. Does not animate subjects or interpret prompts.</p>
              <label htmlFor="studio-effect" className={label}>Camera effect</label>
              <select id="studio-effect" value={effect} disabled={busy} className={field} onChange={event => setEffect(event.target.value as CameraEffect)}>
                <option value="push-in">Push in</option><option value="pull-back">Pull back</option>
                <option value="pan-left">Pan left</option><option value="pan-right">Pan right</option>
              </select>
            </> : <>
              <label htmlFor="studio-motion" className={label}>Motion (optional)</label>
              <textarea id="studio-motion" rows={3} maxLength={2000} value={prompt} disabled={busy}
                placeholder="Gentle wind moves the leaves." onChange={event => setPrompt(event.target.value)}
                className="w-full resize-y rounded-lg border border-input bg-background p-3 text-sm focus-visible:outline-2 focus-visible:outline-ring" />
            </>}
            {videoEngine === "ai" ? <p className="text-sm">Local LTX: 30 seconds, landscape 16:9. Requires a compatible CUDA GPU.</p> : <>
              <label htmlFor="studio-video-aspect" className={label}>Video shape</label>
              <select id="studio-video-aspect" value={videoAspect} disabled={busy} className={field}
                onChange={event => setVideoAspect(event.target.value as VideoAspect)}>
                {VIDEO_ASPECTS.map(option => <option key={option}>{option}</option>)}
              </select>
              <label htmlFor="studio-duration" className={label}>Length in seconds (1 to 30, default {videoEngine === "camera" ? "5" : "provider default"})</label>
              <input id="studio-duration" type="number" min={1} max={30} step={1} value={duration} disabled={busy} className={field}
                onChange={event => setDuration(event.target.value)} />
            </>}
            {videoEngine === "compatible" && <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" checked={allowRemote} disabled={busy} className="mt-1 h-5 w-5" onChange={event => setAllowRemote(event.target.checked)} />
              <span>Allow a configured hosted video service. Sends your picture and prompt to that service.</span>
            </label>}
          </>}

          {mode === "enhance" && <>
            <label htmlFor="studio-enhance-engine" className={label}>Enhancement engine</label>
            <select id="studio-enhance-engine" value={enhanceEngine} disabled={busy} className={field} onChange={event => setEnhanceEngine(event.target.value as EnhanceEngine)}>
              <option value="ai">Real-ESRGAN AI{engines?.upscale ? "" : " — model missing"}</option>
              <option value="resize">Local Lanczos resizing (no AI)</option>
            </select>
            <label htmlFor="studio-scale" className={label}>Resolution</label>
            <select id="studio-scale" value={scale} disabled={busy} className={field}
              onChange={event => setScale(Number(event.target.value) as 2 | 4)}>
              <option value={2}>2× larger</option><option value={4}>4× larger</option>
            </select>
            {enhanceEngine === "resize" && <p className="text-xs text-muted-foreground">Resamples pixels to the selected resolution without inventing detail.</p>}
          </>}

          <button type="submit" className={primary} disabled={busy || preparing || !ready || (needsPicture && !source) || (needsPrompt && !prompt.trim())}>
            {busy ? "Working on it…" : `Run ${info.label.toLowerCase()}`}
          </button>
          {busy && <button type="button" className={button + " w-full"} onClick={() => request.current?.abort()}>Stop waiting</button>}
          {busy && <p role="status" className="text-sm text-muted-foreground">Your job is running on this computer. Large jobs can take minutes.</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </form>
      </div>
    </div>
  );
}

function setupText(mode: Mode): string {
  if (mode === "animate") return "Selected video engine is not ready. Install FFmpeg for camera motion or start the LTX runner, then refresh engine status.";
  return "Selected engine is not ready. Run the local setup in FREE-SETUP.md, then refresh engine status.";
}
