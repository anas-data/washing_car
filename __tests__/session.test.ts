import { describe, it, expect, beforeAll } from "vitest";
import { SignJWT } from "jose";

/**
 * Session JWT signing/verification — the core of API authentication.
 * Secrets must be set before the module is imported (env is read at import).
 */
let sdk: (typeof import("../server/_core/sdk"))["sdk"];

beforeAll(async () => {
  process.env.JWT_SECRET = "unit-test-secret-value-at-least-32-bytes!";
  process.env.VITE_APP_ID = "test-app-id";
  ({ sdk } = await import("../server/_core/sdk"));
});

describe("session tokens", () => {
  it("round-trips a signed session", async () => {
    const token = await sdk.signSession({
      openId: "user-123",
      appId: "test-app-id",
      name: "Test User",
    });

    const payload = await sdk.verifySession(token);
    expect(payload).not.toBeNull();
    expect(payload?.openId).toBe("user-123");
    expect(payload?.appId).toBe("test-app-id");
    expect(payload?.name).toBe("Test User");
  });

  it("rejects a tampered token", async () => {
    const token = await sdk.signSession({
      openId: "user-123",
      appId: "test-app-id",
      name: "Test User",
    });
    const tampered =
      token.slice(0, -3) + (token.endsWith("aaa") ? "bbb" : "aaa");

    expect(await sdk.verifySession(tampered)).toBeNull();
  });

  it("rejects a token signed with a different secret", async () => {
    const otherKey = new TextEncoder().encode("some-other-secret-key-32bytes");
    const forged = await new SignJWT({
      openId: "attacker",
      appId: "test-app-id",
      name: "Attacker",
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setExpirationTime(Math.floor(Date.now() / 1000) + 3600)
      .sign(otherKey);

    expect(await sdk.verifySession(forged)).toBeNull();
  });

  it("rejects an expired token", async () => {
    const expired = await sdk.signSession(
      { openId: "user-123", appId: "test-app-id", name: "Test User" },
      { expiresInMs: -10_000 },
    );

    expect(await sdk.verifySession(expired)).toBeNull();
  });

  it("rejects a missing token", async () => {
    expect(await sdk.verifySession(undefined)).toBeNull();
    expect(await sdk.verifySession("")).toBeNull();
    expect(await sdk.verifySession(null)).toBeNull();
  });
});
