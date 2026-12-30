/** Server-only runner for a local ComfyUI workflow. Loopback origins only. */
import { randomUUID } from "node:crypto";
import { cancelComfyJob } from "./comfy-cancel";
import { ImageGenerationError } from "../services/image-generation";

type Env = Readonly<Record<string, string | undefined>>;
type Fetch = typeof fetch;
export type Graph = Record<string, { class_type: string; inputs: Record<string, unknown> }>;

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const safeName = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9_.-]{1,180}\.png$/.test(value);

export function comfyOrigin(env: Env): URL {
  let base: URL;
  try {
    base = new URL(env.IMAGE_COMFYUI_ORIGIN ?? "");
    if (!["http:", "https:"].includes(base.protocol) || !["127.0.0.1", "[::1]"].includes(base.hostname) ||
      base.username || base.password || base.pathname !== "/" || base.search || base.hash) throw new Error();
  } catch { throw new ImageGenerationError("unconfigured"); }
  return base;
}

export function comfyConfigured(env: Env): boolean {
  try { comfyOrigin(env); return true; } catch { return false; }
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
      if (size > limit) { await reader.cancel(); throw new ImageGenerationError("backend"); }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.byteLength; }
  return bytes;
}

export type WorkflowRun = {
  env: Env;
  signal: AbortSignal;
  uploads: Uint8Array[];                       // PNG bytes, already validated by the caller
  build: (uploadedNames: string[]) => Graph;   // builds the workflow from ComfyUI's stored names
  outputNode: string;
  outputLimit: number;
  request?: Fetch;
  pollMs?: number;
};

/** Uploads inputs, queues the graph, polls until done, and returns the PNG from the output node. */
export async function runWorkflow(run: WorkflowRun): Promise<Uint8Array> {
  const base = comfyOrigin(run.env);
  const timeoutMs = Number(run.env.IMAGE_COMFYUI_TIMEOUT_MS ?? 600_000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 1_800_000) {
    throw new ImageGenerationError("unconfigured");
  }
  const deadline = AbortSignal.any([run.signal, AbortSignal.timeout(timeoutMs)]);
  deadline.throwIfAborted();
  const fetcher = run.request ?? fetch;
  const call = (path: string, init?: RequestInit) => fetcher(new URL(path, base), {
    ...init, signal: deadline, redirect: "error", cache: "no-store",
  });
  const json = async (path: string, init?: RequestInit) =>
    JSON.parse(new TextDecoder().decode(await readBounded(await call(path, init), 512_000)));

  const names: string[] = [];
  for (const bytes of run.uploads) {
    const form = new FormData();
    const filename = `studyfrog-src-${randomUUID()}.png`;
    form.append("image", new Blob([new Uint8Array(bytes)], { type: "image/png" }), filename);
    form.append("type", "input");
    form.append("overwrite", "false");
    const uploaded = await json("/upload/image", { method: "POST", body: form });
    if (!safeName(uploaded?.name) || (uploaded.subfolder !== undefined && uploaded.subfolder !== "")) {
      throw new ImageGenerationError("backend");
    }
    names.push(uploaded.name);
  }

  const queued = await json("/prompt", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: run.build(names) }),
  });
  const id: unknown = queued?.prompt_id;
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id)) throw new ImageGenerationError("backend");

  const pollMs = run.pollMs ?? 1500;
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
      const image = entry.outputs?.[run.outputNode]?.images?.[0];
      if (image?.type !== "temp" || !safeName(image.filename) || (image.subfolder !== undefined && image.subfolder !== "")) {
        throw new ImageGenerationError("backend");
      }
      const result = await call("/view?" + new URLSearchParams({ filename: image.filename, type: "temp" }));
      const bytes = await readBounded(result, run.outputLimit);
      if (bytes.length < 24 || !PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) {
        throw new ImageGenerationError("backend");
      }
      return bytes;
    }
  } finally {
    if (deadline.aborted) await cancelComfyJob(base, id, fetcher, run.env.IMAGE_COMFYUI_TARGETED_CANCEL === "1");
  }
}
