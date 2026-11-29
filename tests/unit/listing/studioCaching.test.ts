import { describe, expect, it } from "vitest";

import { pickRelated } from "@/lib/listing/related";
import { shouldInvalidateStudios } from "@/lib/listing/studioCacheInvalidation";

const studio = (id: string, locationValue: string, type: string[] = []) => ({
    id,
    locationValue,
    category: "Indoor Studio",
    type,
    venueTypes: [],
    setFeatures: [],
});

describe("pickRelated", () => {
    const subject = studio("me", "Delhi", ["podcast"]);

    it("never picks the studio itself and prefers the same city", () => {
        const published = [subject, studio("far", "Mumbai", ["podcast"]), studio("near", "Delhi")];
        expect(pickRelated(subject, published)).toEqual(["near", "far"]);
    });

    it("drops studios that share neither city nor category, and caps the list", () => {
        const published = [studio("none", "Pune"), ...Array.from({ length: 6 }, (_, index) => studio(`d${index}`, "Delhi"))];
        const picked = pickRelated(subject, published);
        expect(picked).toHaveLength(4);
        expect(picked).not.toContain("none");
        expect(picked).toEqual(["d0", "d1", "d2", "d3"]);
    });
});

describe("shouldInvalidateStudios", () => {
    const updated = { id: "x" };

    it("flags writes to studio data", () => {
        for (const [model, operation] of [["Listing", "update"], ["ListingBlock", "create"], ["ListingSet", "deleteMany"], ["Review", "upsert"], ["Amenities", "create"], ["Package", "updateMany"], ["ListingSearchDoc", "upsert"]]) {
            expect(shouldInvalidateStudios(model, operation, {}, updated), `${model}.${operation}`).toBe(true);
        }
    });

    it("ignores reads and unrelated models", () => {
        expect(shouldInvalidateStudios("Listing", "findMany", {}, [])).toBe(false);
        expect(shouldInvalidateStudios("Listing", "count", {}, 3)).toBe(false);
        expect(shouldInvalidateStudios("Reservation", "create", {}, updated)).toBe(false);
        expect(shouldInvalidateStudios(undefined, "update", {}, updated)).toBe(false);
    });

    it("skips writes that changed nothing", () => {
        expect(shouldInvalidateStudios("Listing", "updateMany", {}, { count: 0 })).toBe(false);
        expect(shouldInvalidateStudios("ListingBlock", "deleteMany", {}, { count: 0 })).toBe(false);
        expect(shouldInvalidateStudios("Listing", "updateManyAndReturn", {}, [])).toBe(false);
        expect(shouldInvalidateStudios("Listing", "updateMany", {}, { count: 2 })).toBe(true);
    });

    it("flags user writes only when they change publicly shown host or reviewer fields", () => {
        expect(shouldInvalidateStudios("User", "update", { data: { name: "Asha" } }, updated)).toBe(true);
        expect(shouldInvalidateStudios("User", "update", { data: { profileImage: null } }, updated)).toBe(true);
        expect(shouldInvalidateStudios("User", "updateMany", { data: { is_verified: true } }, { count: 1 })).toBe(true);
        expect(shouldInvalidateStudios("User", "upsert", { update: { languages: ["Hindi"] }, create: {} }, updated)).toBe(true);
        expect(shouldInvalidateStudios("User", "delete", { where: { id: "x" } }, updated)).toBe(true);
    });

    it("ignores user writes that leave public fields alone", () => {
        expect(shouldInvalidateStudios("User", "update", { data: { hashedPassword: "h", favoriteIds: [] } }, updated)).toBe(false);
        expect(shouldInvalidateStudios("User", "update", { data: { name: undefined } }, updated)).toBe(false);
        expect(shouldInvalidateStudios("User", "create", { data: { name: "New" } }, updated)).toBe(false);
        expect(shouldInvalidateStudios("User", "upsert", { update: {}, create: { name: "New" } }, updated)).toBe(false);
        expect(shouldInvalidateStudios("User", "updateMany", { data: { name: "A" } }, { count: 0 })).toBe(false);
        expect(shouldInvalidateStudios("User", "findUnique", { data: { name: "A" } }, updated)).toBe(false);
    });
});
