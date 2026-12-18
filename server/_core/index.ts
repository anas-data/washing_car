import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { registerOAuthRoutes } from "./oauth";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { createCorsMiddleware } from "./cors";
import { ENV } from "./env";

/**
 * Fail fast on missing configuration: an empty JWT_SECRET makes session
 * creation fail deep inside the OAuth callback with a cryptic jose error,
 * and without DATABASE_URL every data endpoint is dead on arrival.
 */
function assertRequiredEnv(): void {
  const missing: string[] = [];
  if (!ENV.cookieSecret) missing.push("JWT_SECRET");
  if (!ENV.databaseUrl) missing.push("DATABASE_URL");

  if (missing.length > 0) {
    console.error(
      `[api] Missing required environment variables: ${missing.join(", ")}`,
    );
    console.error(
      "[api] Copy .env.example to .env and fill in the values, then restart.",
    );
    process.exit(1);
  }

  if (!ENV.oAuthServerUrl) {
    console.warn(
      "[api] WARNING: OAUTH_SERVER_URL is not configured — login will not work.",
    );
  }
}

async function startServer() {
  assertRequiredEnv();

  const app = express();
  const server = createServer(app);

  // Security headers (API-only defaults) + basic abuse protection.
  app.use(helmet());
  app.use(
    "/api",
    rateLimit({
      windowMs: 60_000,
      limit: 300, // generous enough for polling/batching, stops scripted abuse
      standardHeaders: "draft-7",
      legacyHeaders: false,
      skip: (req) => req.path === "/health",
    }),
  );

  // Strict CORS allow-list (see ./cors.ts) — never reflect arbitrary origins.
  app.use(createCorsMiddleware());

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  registerOAuthRoutes(app);

  // Friendly entry point for the preview / service root.
  app.get("/", (_req, res) => {
    res.json({
      service: "carwash-inventory API",
      status: "ok",
      endpoints: {
        health: "/api/health",
        trpc: "/api/trpc",
        oauthCallback: "/api/oauth/callback",
      },
    });
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    }),
  );

  const port = parseInt(process.env.PORT || "3000", 10);

  // The client derives the API URL from a fixed port mapping (8081 -> 3000),
  // so silently moving to another port would break every request. Fail loudly.
  server.once("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") {
      console.error(
        `[api] Port ${port} is already in use. Stop the other process or set PORT to a different value.`,
      );
    } else {
      console.error("[api] Failed to start server:", err);
    }
    process.exit(1);
  });

  server.listen(port, () => {
    console.log(`[api] server listening on port ${port}`);
  });
}

startServer().catch((error) => {
  console.error("[api] Fatal startup error:", error);
  process.exit(1);
});
