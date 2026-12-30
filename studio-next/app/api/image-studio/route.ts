import { authorizeStudioRequest } from "../../../lib/services/local-request";
import {
  createImageGenerator,
  ImageGenerationError,
  resolveImageOptions,
  MAX_SOURCE_IMAGE_BYTES,
} from "../../../lib/services/image-generation";

export const runtime = "nodejs";
// A base64 PNG of MAX_SOURCE_IMAGE_BYTES is about 4/3 of that size, plus JSON fields.
const PROMPT_BODY = 16_384;
const MAX_BODY = Math.ceil(MAX_SOURCE_IMAGE_BYTES * 4 / 3) + PROMPT_BODY;
let busy = false;
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const reply = (error: string, status: number) => Response.json({ error }, { status, headers });

async function parse(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new TypeError();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, raw = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) {
        await reader.cancel();
        throw new RangeError();
      }
      raw += decoder.decode(value, { stream: true });
      // Prompt-only requests keep the small limit. Only a body that declares a
      // "source" field early may use the larger upload budget.
      if (size > PROMPT_BODY && !raw.includes('"source"')) {
        await reader.cancel();
        throw new RangeError();
      }
    }
    return JSON.parse(raw + decoder.decode());
  } finally { reader.releaseLock(); }
}

// Only canonical base64 is accepted. The decoded bytes are validated as PNG later.
function decodeSource(value: unknown): Uint8Array | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new TypeError("The source image must be PNG data encoded as base64.");
  }
  return new Uint8Array(Buffer.from(value, "base64"));
}

export async function POST(request: Request) {
  const denied = await authorizeStudioRequest(request, "x-studyforge-image");
  if (denied) return denied;
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply("Expected a JSON request.", 415);
  }
  if (busy) return reply("An image is already being generated. Try again when it finishes.", 429);
  busy = true;
  try {
    let body;
    try { body = await parse(request); }
    catch (error) { return error instanceof RangeError ? reply("Image request is too large.", 413) : reply("Invalid JSON request.", 400); }
    if (typeof body?.prompt !== "string" || !body.prompt.trim() || body.prompt.length > 2000 || body.model !== "flux-schnell") {
      return reply("Enter a prompt up to 2,000 characters and select FLUX.1 Schnell.", 400);
    }
    let options;
    try {
      options = resolveImageOptions({
        aspect: body.aspect,
        steps: body.steps,
        seed: body.seed,
        source: decodeSource(body.source),
        strength: body.strength,
      });
    } catch (error) {
      return reply(error instanceof TypeError ? error.message : "Invalid image options.", 400);
    }
    const image = await createImageGenerator(process.env).generateImage(body.prompt, body.model, request.signal, options);
    return new Response(image, {
      headers: { ...headers, "Content-Type": "image/png", "X-StudyForge-Seed": String(options.seed) },
    });
  } catch (error) {
    if (request.signal.aborted) return reply("Image request cancelled.", 499);
    if (error instanceof ImageGenerationError && error.kind === "unconfigured") {
      return reply("Configure the local ComfyUI origin in Image Studio setup.", 503);
    }
    if (error instanceof Error && error.name === "TimeoutError") return reply("Local image generation timed out. Check the ComfyUI queue.", 504);
    console.warn("[image-studio] Local image backend did not return an image");
    return reply("Local image generation failed. Check that ComfyUI and the FLUX model files are ready.", 502);
  } finally { busy = false; }
}
