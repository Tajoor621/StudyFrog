import { authorizeStudioRequest } from "../../../../lib/services/local-request";
import { probeEngines } from "../../../../lib/studio/engine-status";

export const runtime = "nodejs";
export async function POST(request: Request) {
  const denied = await authorizeStudioRequest(request, "x-studyforge-studio");
  if (denied) return denied;
  return Response.json(await probeEngines(process.env), { headers: { "Cache-Control": "no-store" } });
}
