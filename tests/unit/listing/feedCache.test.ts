import { beforeEach, describe, expect, it, vi } from "vitest";

const { getListingFeedPage, cachedCalls } = vi.hoisted(() => ({
    getListingFeedPage: vi.fn(async (params: unknown) => params),
    cachedCalls: [] as unknown[],
}));

vi.mock("next/cache", () => ({
    unstable_cache: (fn: (params: unknown) => unknown) => (params: unknown) => {
        cachedCalls.push(params);
        return fn(params);
    },
}));

vi.mock("@/lib/listing/service", () => ({ ListingService: { getListingFeedPage } }));

import { coarseLatLng } from "@/lib/geo";
import { getFeedPage } from "@/lib/listing/feedCache";

const PRECISE: [number, number] = [28.535512, 77.391027];
const sort = { region: null, origin: PRECISE, order: "distance" as const };

describe("coarseLatLng", () => {
    it("rounds to three decimals", () => {
        expect(coarseLatLng(PRECISE)).toEqual([28.536, 77.391]);
        expect(coarseLatLng([-12.34449, 0.0004])).toEqual([-12.344, 0]);
    });
});

describe("getFeedPage", () => {
    beforeEach(() => {
        cachedCalls.length = 0;
        getListingFeedPage.mockClear();
    });

    it("keys the cache and the query on a coarse origin and search point, never the precise one", async () => {
        await getFeedPage({ filters: { near: PRECISE }, sort, page: 2 });
        expect(cachedCalls).toEqual([{ filters: { near: [28.536, 77.391] }, sort: { ...sort, origin: [28.536, 77.391] }, page: 2 }]);
        expect(getListingFeedPage).toHaveBeenCalledWith(cachedCalls[0]);
    });

    it("lands nearby visitors on the same cache entry", async () => {
        await getFeedPage({ filters: {}, sort: { ...sort, origin: [28.5357, 77.3911] } });
        await getFeedPage({ filters: {}, sort: { ...sort, origin: [28.5362, 77.3908] } });
        expect(cachedCalls[0]).toEqual(cachedCalls[1]);
    });

    it("skips the cache for date searches but still queries with the coarse origin", async () => {
        await getFeedPage({ filters: { date: "2026-12-01" }, sort });
        expect(cachedCalls).toHaveLength(0);
        expect(getListingFeedPage).toHaveBeenCalledWith({ filters: { date: "2026-12-01" }, sort: { ...sort, origin: [28.536, 77.391] } });
    });

    it("leaves unlocated requests untouched", async () => {
        const unlocated = { filters: { category: "podcast" }, sort: { region: "delhi-ncr", origin: null, order: "recommended" as const } };
        await getFeedPage(unlocated);
        expect(cachedCalls).toEqual([unlocated]);
    });
});
