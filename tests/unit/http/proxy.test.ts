import { unstable_doesMiddlewareMatch as doesProxyMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { checkSiteRateLimit, SITE_RATE_LIMIT } from "@/lib/security/siteRateLimit";
import { config, proxy } from "@/proxy";

const matches = (url: string, headers: Record<string, string> = {}) => doesProxyMatch({ config, nextConfig: {}, url, headers });

const post = (url: string, headers: Record<string, string>) => proxy(new NextRequest(url, { method: "POST", headers }));

describe("proxy matcher", () => {
  it("still guards API routes when a prefetch header is sent", () => {
    expect(matches("/api/upload/cleanup", { "next-router-prefetch": "1" })).toBe(true);
    expect(matches("/api/upload/cleanup", { purpose: "prefetch" })).toBe(true);
  });

  it("skips page prefetches, sign-in routes and static files", () => {
    expect(matches("/studios", { "next-router-prefetch": "1" })).toBe(false);
    expect(matches("/api/auth/session")).toBe(false);
    expect(matches("/_next/static/chunk.js")).toBe(false);
    expect(matches("/studios")).toBe(true);
  });
});

describe("proxy", () => {
  afterEach(() => vi.unstubAllEnvs());

  const session = { cookie: "authjs.session-token=x", host: "contcave.com" };

  it("rejects a signed-in mutation from another origin", async () => {
    const response = await post("https://contcave.com/api/upload/cleanup", { ...session, origin: "https://evil.example" });
    expect(response.status).toBe(403);
    expect(response.headers.get("Content-Security-Policy")).toBeTruthy();
  });

  it("requires https for the origin in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const send = (origin: string) => post("https://contcave.com/api/upload/presign", { ...session, origin });
    expect((await send("http://contcave.com")).status).toBe(403);
    expect((await send("https://contcave.com")).status).toBe(200);
  });

  it("hides the admin area on the public host and unknown APIs on the admin host", async () => {
    const visit = (host: string, path: string) => proxy(new NextRequest(`https://${host}${path}`, { headers: { host } }));
    expect((await visit("contcave.com", "/admin/dashboard")).status).toBe(404);
    expect((await visit("admin.contcave.com", "/api/search")).status).toBe(404);
    const rewritten = await visit("admin.contcave.com", "/dashboard");
    expect(rewritten.headers.get("x-middleware-rewrite")).toContain("/admin/dashboard");
  });
});

describe("checkSiteRateLimit", () => {
  it("blocks past the limit until the block runs out", () => {
    const start = 1_000_000;
    for (let count = 0; count < SITE_RATE_LIMIT.maxRequests; count += 1) {
      expect(checkSiteRateLimit("1.1.1.1", start).allowed).toBe(true);
    }
    expect(checkSiteRateLimit("1.1.1.1", start).allowed).toBe(false);
    expect(checkSiteRateLimit("1.1.1.1", start + SITE_RATE_LIMIT.windowMs + 1).allowed).toBe(false);
    expect(checkSiteRateLimit("2.2.2.2", start).allowed).toBe(true);
    expect(checkSiteRateLimit("1.1.1.1", start + SITE_RATE_LIMIT.blockDurationMs + 1).allowed).toBe(true);
  });
});
