import { describe, expect, it, vi } from "vitest";

import { placesOf } from "@/lib/listing/cities";
import { buildSearchStart } from "@/lib/search/start";

import { studio } from "../listing/placeFixtures";

vi.mock("next/cache", () => ({ unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/lib/prismadb", () => ({ default: {} }));
vi.mock("@/lib/listing/service", () => ({ ListingService: {} }));

const many = (count: number, overrides: Parameters<typeof studio>[0]) => Array.from({ length: count }, () => studio(overrides));

describe("buildSearchStart", () => {
    const start = buildSearchStart(placesOf([
        ...many(3, { locationValue: "Lucknow", venueTypes: ["Podcast Studio"] }),
        ...many(4, { locationValue: "Jaipur", venueTypes: ["Podcast Studio"] }),
        ...many(3, { locationValue: "Jaipur", venueTypes: ["Event Space"] }),
        ...many(2, { locationValue: "Lucknow", venueTypes: ["Recording Studio"] }),
    ]));

    it("shows each studio type once, where it has the most studios, and only when it has a page", () => {
        expect(start.types.map(({ href, detail }) => [href, detail])).toEqual([
            ["/studios/jaipur/podcast-studios", "Jaipur · 4 studios"],
            ["/studios/jaipur/event-spaces", "Jaipur · 3 studios"],
        ]);
    });

    it("lists cities by studio count", () => {
        expect(start.cities.map(({ title, detail }) => [title, detail])).toEqual([["Jaipur", "7 studios"], ["Lucknow", "5 studios"]]);
    });

    it("uses a different studio photo on every row while there are enough", () => {
        const images = [...start.types, ...start.cities].map(({ image }) => image);
        expect(new Set(images).size).toBe(images.length);
    });

    it("counts a metro's cities once, under the metro", () => {
        const { cities } = buildSearchStart(placesOf([...many(2, { locationValue: "Delhi" }), ...many(2, { locationValue: "Noida" })]));
        expect(cities.map(({ title, detail }) => [title, detail])).toEqual([["Delhi NCR", "4 studios"]]);
    });
});
