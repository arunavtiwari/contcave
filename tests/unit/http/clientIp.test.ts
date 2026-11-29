import { describe, expect, it } from "vitest";

import { getClientIp } from "@/lib/http/requestMeta";

const headers = (values: Record<string, string>) => new Headers(values);

describe("getClientIp", () => {
    it("trusts Cloudflare's client IP when the request arrives from a Cloudflare edge", () => {
        expect(getClientIp(headers({ "x-vercel-forwarded-for": "172.68.10.5", "cf-connecting-ip": "49.36.1.20" }))).toBe("49.36.1.20");
        expect(getClientIp(headers({ "x-vercel-forwarded-for": "2606:4700::1", "cf-connecting-ip": "49.36.1.20" }))).toBe("49.36.1.20");
    });

    it("ignores a forged Cloudflare header on a request that skipped Cloudflare", () => {
        expect(getClientIp(headers({ "x-vercel-forwarded-for": "203.0.113.9", "cf-connecting-ip": "1.2.3.4" }))).toBe("203.0.113.9");
    });

    it("falls back to the proxy headers and then to unknown", () => {
        expect(getClientIp(headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
        expect(getClientIp(headers({ "cf-connecting-ip": "1.2.3.4" }))).toBe("unknown");
    });
});
