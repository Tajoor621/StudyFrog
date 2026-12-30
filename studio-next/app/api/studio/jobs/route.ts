import { authorizeStudioRequest } from "../../../../lib/services/local-request";
import { ImageGenerationError, MAX_SOURCE_IMAGE_BYTES } from "../../../../lib/services/image-generation";
import { VideoGenerationError } from "../../../../lib/services/video-waterfall";
import { normalizeJob } from "../../../../lib/studio/jobs";
import { defaultRunners, runJob } from "../../../../lib/studio/dispatch";

export const runtime = "nodejs";
// Without a picture, a body is refused above 16 KB. A picture upload is allowed up to
// its base64 size, but only when the "image" field appears early in the JSON.
const PROMPT_BODY = 16_384;
const MAX_BODY = Math.ceil(MAX_SOURCE_IMAGE_BYTES * 4 / 3) + PROMPT_BODY;
let busy = false;
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const reply = (error: string, status: number) => Response.json({ error }, { status, headers });

async function parse(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new TypeError();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, raw = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) { await reader.cancel(); throw new RangeError(); }
      raw += decoder.decode(value, { stream: true });
      if (size > PROMPT_BODY && !raw.includes('"image"')) { await reader.cancel(); throw new RangeError(); }
    }
    return JSON.parse(raw + decoder.decode());
  } finally { reader.releaseLock(); }
}

function failure(error: unknown, aborted: boolean): Response {
  if (aborted) return reply("Cancelled.", 499);
  if (error instanceof TypeError) return reply(error.message, 400);
  if (error instanceof ImageGenerationError && error.kind === "unconfigured") {
    return reply("This mode needs the local engine. Start ComfyUI on this computer and set IMAGE_COMFYUI_ORIGIN.", 503);
  }
  if (error instanceof VideoGenerationError) {
    return reply("No picture-to-video engine is ready. Start the local runner or enable a configured proxy.", 503);
  }
  if (error instanceof Error && error.name === "TimeoutError") return reply("The job timed out. Check the local engine queue.", 504);
  if (error instanceof ImageGenerationError) return reply("The local engine did not return a result. Check ComfyUI and its model files.", 502);
  console.warn("[studio] Unexpected job failure");
  return reply("Generation failed. Try again.", 500);
}

export async function POST(request: Request) {
  const denied = await authorizeStudioRequest(request, "x-studyforge-studio");
  if (denied) return denied;
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply("Expected a JSON request.", 415);
  }
  if (busy) return reply("A job is already running. Wait for it to finish.", 429);
  busy = true;
  try {
    let body: unknown;
    try { body = await parse(request); }
    catch (error) {
      return error instanceof RangeError ? reply("The picture is too large. Use a PNG up to 8 MB.", 413)
        : reply("The request is not valid JSON.", 400);
    }
    let job;
    try { job = normalizeJob(body); }
    catch (error) { return failure(error, request.signal.aborted); }
    const output = await runJob(job, process.env, defaultRunners(process.env), request.signal);
    if (output.kind === "picture") {
      return new Response(new Uint8Array(output.bytes), {
        headers: {
          ...headers, "Content-Type": "image/png",
          ...(output.seed !== undefined && { "X-StudyForge-Seed": String(output.seed) }),
        },
      });
    }
    if ("videoBytes" in output) return new Response(new Uint8Array(output.videoBytes), {
      headers: { ...headers, "Content-Type": "video/mp4", "X-StudyForge-Provider": output.provider },
    });
    return Response.json({ videoUrl: output.videoUrl, provider: output.provider }, { headers });
  } catch (error) {
    return failure(error, request.signal.aborted);
  } finally { busy = false; }
}
