import { beforeAll, describe, expect, it, vi } from "vitest";

import { LISTING_PREVIEW_PARAM, LISTING_PREVIEW_TTL_DAYS, listingShareLink, previewTokenStatus } from "@/lib/listing/preview";
import { rejectListingSchema } from "@/schemas/listing";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 1);
const pending = { id: "665f1c2b9a1b2c3d4e5f6a7b", slug: "qa-loft", active: false, status: "PENDING", listingType: "STANDARD" };

const tokenOf = (path: string) => new URL(path, "https://contcave.test").searchParams.get(LISTING_PREVIEW_PARAM) ?? undefined;

beforeAll(() => {
    vi.stubEnv("AUTH_SECRET", "unit-test-secret");
});

describe("listing preview links", () => {
    it("shares public studios without a token", () => {
        const link = listingShareLink({ ...pending, active: true, status: "VERIFIED" }, NOW);
        expect(link.expiresAt).toBeNull();
        expect(tokenOf(link.path)).toBeUndefined();
    });

    it("signs a pending studio's link that stays valid for the preview lifetime", () => {
        const link = listingShareLink(pending, NOW);
        const token = tokenOf(link.path);
        expect(link.expiresAt).toBe(new Date(NOW + LISTING_PREVIEW_TTL_DAYS * DAY_MS).toISOString());
        expect(previewTokenStatus(pending.id, token, NOW)).toBe("valid");
        expect(previewTokenStatus(pending.id, token, NOW + (LISTING_PREVIEW_TTL_DAYS + 1) * DAY_MS)).toBe("expired");
    });

    it("rejects missing, forged and other studios' tokens", () => {
        const token = tokenOf(listingShareLink(pending, NOW).path);
        expect(previewTokenStatus(pending.id, undefined, NOW)).toBe("invalid");
        expect(previewTokenStatus(pending.id, "0.forged", NOW)).toBe("invalid");
        expect(previewTokenStatus("665f1c2b9a1b2c3d4e5f6a7c", token, NOW)).toBe("invalid");
    });
});

describe("listing rejection", () => {
    it("requires a reason of at least 10 characters", () => {
        expect(rejectListingSchema.safeParse({ listingId: pending.id, reason: "  unclear " }).success).toBe(false);
        expect(rejectListingSchema.safeParse({ listingId: pending.id, reason: "Ownership proof is unclear." }).success).toBe(true);
    });
});
