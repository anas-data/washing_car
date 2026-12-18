import { describe, it, expect } from "vitest";
import { createOriginChecker } from "../server/_core/cors";

/**
 * The CORS allow-list is a security boundary: reflecting arbitrary origins
 * with credentials would let any website read authenticated responses.
 */
describe("CORS allow-list", () => {
  const env = {
    CORS_ALLOWED_ORIGINS: "https://app.example.com, https://ops.example.com/",
    EXPO_WEB_PREVIEW_URL: "https://8081-preview.example.com",
  } as unknown as NodeJS.ProcessEnv;
  const check = createOriginChecker(env);

  it("blocks unknown origins", () => {
    expect(check("https://evil.example", "3000-sandbox.e2b.app")).toBe(false);
    expect(check("https://attacker.example", "localhost:3000")).toBe(false);
  });

  it("allows localhost on any port (local development)", () => {
    expect(check("http://localhost:8081", "localhost:3000")).toBe(true);
    expect(check("http://127.0.0.1:19006", "127.0.0.1:3000")).toBe(true);
  });

  it("allows the Metro port on the exact same host only", () => {
    // API on 3000-abc.e2b.app <-> web on 8081-abc.e2b.app
    expect(check("https://8081-abc.e2b.app", "3000-abc.e2b.app")).toBe(true);
    // ...but never another sandbox's Metro origin
    expect(check("https://8081-evil.e2b.app", "3000-abc.e2b.app")).toBe(false);
    // and not the API origin itself pretending to be Metro
    expect(check("https://3000-abc.e2b.app", "3000-abc.e2b.app")).toBe(false);
  });

  it("allows explicitly configured origins (trailing slash tolerated)", () => {
    expect(check("https://app.example.com", "api.example.com")).toBe(true);
    expect(check("https://ops.example.com", "api.example.com")).toBe(true);
    expect(check("https://8081-preview.example.com", "anything")).toBe(true);
  });

  it("does not allow arbitrary sibling subdomains", () => {
    expect(check("https://admin.example.com", "api.example.com")).toBe(false);
  });

  it("ignores a missing host for the same-host rule", () => {
    expect(check("https://8081-abc.e2b.app", undefined)).toBe(false);
  });
});
