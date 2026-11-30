import { afterEach, describe, expect, it, vi } from "vitest";

import { buildCSP } from "@/lib/http/securityHeaders";

const scriptSrc = (csp: string) => csp.split(";").map((part) => part.trim()).find((part) => part.startsWith("script-src")) ?? "";

describe("buildCSP script-src", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("locks production scripts to the nonce with strict-dynamic", () => {
    vi.stubEnv("NODE_ENV", "production");
    const policy = scriptSrc(buildCSP("abc"));
    expect(policy).toContain("'nonce-abc'");
    expect(policy).toContain("'strict-dynamic'");
    expect(policy).not.toContain("'unsafe-eval'");
  });

  it("lets development load Turbopack's lazy same-origin chunks", () => {
    vi.stubEnv("NODE_ENV", "development");
    const policy = scriptSrc(buildCSP("abc"));
    expect(policy).toContain("'nonce-abc'");
    expect(policy).toContain("'self'");
    expect(policy).not.toContain("'strict-dynamic'");
    expect(policy).toContain("'unsafe-eval'");
  });

  it("admits the Google Maps script where strict-dynamic does not apply", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(scriptSrc(buildCSP("abc"))).toContain("https://maps.googleapis.com");
  });
});
