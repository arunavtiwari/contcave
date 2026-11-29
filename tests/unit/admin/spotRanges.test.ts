import { describe, expect, it } from "vitest";

import { resolveSpotRange } from "@/lib/admin/spotRanges";

describe("resolveSpotRange", () => {
    it("accepts the offered ranges", () => {
        expect(resolveSpotRange("7")).toBe(7);
        expect(resolveSpotRange("90")).toBe(90);
    });

    it("falls back to 30 days for anything else", () => {
        expect(resolveSpotRange(undefined)).toBe(30);
        expect(resolveSpotRange("365")).toBe(30);
        expect(resolveSpotRange("abc")).toBe(30);
    });
});
