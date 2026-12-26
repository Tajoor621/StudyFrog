// Next may build request.url from its configured bind hostname rather than
// the browser's Host header. Compare the browser Origin to the real Host.
export function isLocalStudioRequest(request: Request, marker: string): boolean {
  const host = request.headers.get("host") ?? new URL(request.url).host;
  return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?$/.test(host) &&
    request.headers.get("origin") === "http://" + host &&
    request.headers.get(marker) === "1";
}

type Authorizer = (request: Request, marker: string) => Promise<boolean>;
// A deployment must supply a server-side handler that verifies identity,
// permission and the canonical origin. Configuration flags cannot grant access.
function configuredAuthorizer(): Authorizer | undefined {
  return undefined;
}

export function requiresAuthentication(env: NodeJS.ProcessEnv = process.env) {
  return env.NODE_ENV === "production" ||
    [env.STUDIO_HOSTED, env.VERCEL, env.NETLIFY, env.RENDER, env.AWS_LAMBDA_FUNCTION_NAME]
      .some(value => value && !["0", "false"].includes(value.toLowerCase()));
}

export function assertStudioConfiguration() {
  if (requiresAuthentication() && !configuredAuthorizer()) {
    throw new Error("Hosted or production Studio requires a server-side authorization handler.");
  }
}

// Share the rolling window across independently bundled routes in one process.
const state = globalThis as typeof globalThis & { studyFrogStudioRequests?: number[] };
export async function authorizeStudioRequest(request: Request, marker: string): Promise<Response | null> {
  const handler = configuredAuthorizer();
  if (requiresAuthentication() && !handler) {
    return Response.json({error: "Studio authentication is not configured."}, {status: 503});
  }
  if (!(handler ? await handler(request, marker) : isLocalStudioRequest(request, marker))) {
    return Response.json({error: "Unauthorized Studio request."}, {status: 403});
  }
  const now = Date.now();
  const recent = state.studyFrogStudioRequests ??= [];
  while (recent.length && recent[0] <= now - 60_000) recent.shift();
  if (recent.length >= 30) {
    return Response.json({error: "Studio request limit reached."}, {
      status: 429, headers: {"Retry-After": String(Math.ceil((recent[0] + 60_000 - now) / 1000))}
    });
  }
  recent.push(now);
  return null;
}
