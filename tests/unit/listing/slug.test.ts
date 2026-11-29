import { beforeEach, describe, expect, it, vi } from "vitest";

const { findFirst } = vi.hoisted(() => ({ findFirst: vi.fn() }));

vi.mock("@/lib/prismadb", () => ({ default: { listing: { findFirst } } }));

import { generateUniqueSlug, isSlugTaken } from "@/lib/slug";

type Where = { OR: [{ slug: string }, { previousSlugs: { has: string } }]; id?: { not: string } };

const holders = [
    { id: "a", slug: "loft-studio", previousSlugs: ["old-loft"] },
    { id: "b", slug: "loft-studio-1", previousSlugs: ["loft-studio-2"] },
];

const matching = ({ where }: { where: Where }) =>
    holders.find((listing) => {
        const candidate = where.OR[0].slug;
        const holds = listing.slug === candidate || listing.previousSlugs.includes(where.OR[1].previousSlugs.has);
        return holds && listing.id !== where.id?.not;
    }) ?? null;

describe("slugs", () => {
    beforeEach(() => {
        findFirst.mockReset();
        findFirst.mockImplementation(async (args: { where: Where }) => matching(args));
    });

    it("treats a slug kept for an old link as taken", async () => {
        expect(await isSlugTaken("old-loft")).toBe(true);
        expect(await isSlugTaken("loft-studio")).toBe(true);
        expect(await isSlugTaken("fresh-studio")).toBe(false);
    });

    it("lets a studio take back its own earlier slug", async () => {
        expect(await isSlugTaken("old-loft", "a")).toBe(false);
        expect(await isSlugTaken("old-loft", "b")).toBe(true);
    });

    it("skips slugs that are current or kept as previous slugs when generating one", async () => {
        expect(await generateUniqueSlug("Loft Studio")).toBe("loft-studio-3");
        expect(await generateUniqueSlug("Fresh Studio")).toBe("fresh-studio");
    });

    it("falls back to a generic slug for titles with no URL-safe characters", async () => {
        expect(await generateUniqueSlug("!!!")).toBe("listing");
    });
});
