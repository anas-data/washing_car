import type { NextFunction, Request, Response } from "express";

/**
 * CORS allow-list middleware.
 *
 * Reflecting arbitrary origins with credentials would let any website read
 * authenticated responses, so an origin must match one of:
 *   1. Explicit allow-list (CORS_ALLOWED_ORIGINS, comma separated)
 *   2. Env-configured preview URLs (EXPO_WEB_PREVIEW_URL / EXPO_PACKAGER_PROXY_URL)
 *   3. Local dev (localhost / 127.0.0.1 on any port)
 *   4. The Metro web port on the *same* host as this API
 *      (API on 3000-<host> <-> web on 8081-<host>, e.g. preview environments)
 */

function buildExplicitOrigins(env: NodeJS.ProcessEnv): string[] {
  return [
    ...(env.CORS_ALLOWED_ORIGINS?.split(",")
      .map((o) => o.trim())
      .filter(Boolean) ?? []),
    env.EXPO_WEB_PREVIEW_URL,
    env.EXPO_PACKAGER_PROXY_URL,
  ]
    .filter((o): o is string => Boolean(o))
    .map((o) => o.replace(/\/+$/, ""));
}

export function isLocalhostOrigin(origin: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

export function sameHostMetroOrigins(host: string | undefined): string[] {
  if (!host) return [];
  const hostname = host.split(":")[0];
  const match = hostname?.match(/^3000-(.+)$/);
  if (!match) return [];
  return [`https://8081-${match[1]}`, `http://8081-${match[1]}`];
}

export function createOriginChecker(
  env: NodeJS.ProcessEnv = process.env,
): (origin: string, host: string | undefined) => boolean {
  const explicit = buildExplicitOrigins(env);
  return (origin, host) =>
    explicit.includes(origin) ||
    isLocalhostOrigin(origin) ||
    sameHostMetroOrigins(host).includes(origin);
}

export function createCorsMiddleware(
  env: NodeJS.ProcessEnv = process.env,
): (req: Request, res: Response, next: NextFunction) => void {
  const isAllowed = createOriginChecker(env);

  return (req, res, next) => {
    const origin = req.headers.origin;
    const allowed = origin ? isAllowed(origin, req.headers.host) : false;

    // Cache key must vary on Origin when we echo it back.
    res.header("Vary", "Origin");

    if (origin && allowed) {
      res.header("Access-Control-Allow-Origin", origin);
      res.header(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, DELETE, OPTIONS",
      );
      res.header(
        "Access-Control-Allow-Headers",
        "Origin, X-Requested-With, Content-Type, Accept, Authorization",
      );
      res.header("Access-Control-Allow-Credentials", "true");
    }

    // Handle preflight requests
    if (req.method === "OPTIONS") {
      // Allowed origin -> short-circuit with CORS headers; anything else ->
      // fail the preflight (no CORS headers) so the browser blocks it.
      res.sendStatus(allowed ? 204 : 403);
      return;
    }
    next();
  };
}
