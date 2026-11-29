import { describe, expect, it, vi } from "vitest";

import { buildCityDirectory, metrosOf, placesOf } from "@/lib/listing/cities";

import { studio } from "./placeFixtures";

vi.mock("next/cache", () => ({ unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/lib/prismadb", () => ({ default: {} }));
vi.mock("@/lib/listing/service", () => ({ ListingService: {} }));

describe("buildCityDirectory", () => {
    it("groups studios by city slug, keeping every spelling, the lowest verified price and the latest change", () => {
        const directory = buildCityDirectory([
            studio({ locationValue: "Delhi", price: 1500, modified: "2026-10-01T00:00:00.000Z" }),
            studio({ locationValue: "delhi", price: 900, modified: "2026-11-05T00:00:00.000Z" }),
            studio({ locationValue: "Delhi", price: 300, listingType: "CURATED" }),
            studio({ locationValue: "Noida", venueTypes: ["Event Space"] }),
            studio({ locationValue: "  " }),
        ]);

        expect(directory.map((entry) => [entry.slug, entry.count])).toEqual([["delhi", 3], ["noida", 1]]);
        const [delhi, noida] = directory;
        expect(delhi.locationValues).toEqual(["Delhi", "delhi"]);
        expect(delhi.fromPrice).toBe(900);
        expect(delhi.lastModified).toBe("2026-11-05T00:00:00.000Z");
        expect(delhi.categoryCounts["podcast-studios"]).toBe(3);
        expect(noida.categoryCounts).toEqual({ "event-spaces": 1 });
    });

    it("orders by studio count, then name", () => {
        const directory = buildCityDirectory([studio({ locationValue: "Pune" }), studio({ locationValue: "Agra" }), studio({ locationValue: "Pune" })]);
        expect(directory.map((entry) => entry.city)).toEqual(["Pune", "Agra"]);
    });
});

describe("metrosOf", () => {
    it("merges served metro regions that span more than one listed city", () => {
        const directory = buildCityDirectory([
            studio({ locationValue: "Delhi", price: 2000 }),
            studio({ locationValue: "Gurgaon", price: 1200 }),
            studio({ locationValue: "Mumbai" }),
        ]);
        const [ncr, ...rest] = metrosOf(directory);

        expect(rest).toEqual([]);
        expect(ncr).toMatchObject({ city: "Delhi NCR", slug: "delhi-ncr", count: 2, fromPrice: 1200, cities: ["Delhi", "Gurgaon"] });
        expect(ncr.locationValues).toEqual(["Delhi", "Gurgaon"]);
    });

    it("never turns two spellings of one city into a metro", () => {
        expect(metrosOf(buildCityDirectory([studio({ locationValue: "Bengaluru" }), studio({ locationValue: "Bangalore" })]))).toEqual([]);
    });

    it("builds Mumbai MMR and Chandigarh Tricity pages from the shared regions", () => {
        const metros = metrosOf(buildCityDirectory([
            studio({ locationValue: "Mumbai" }),
            studio({ locationValue: "Thane" }),
            studio({ locationValue: "Chandigarh" }),
            studio({ locationValue: "Zirakpur" }),
        ]));
        expect(metros.map((metro) => metro.slug)).toEqual(["mumbai-mmr", "chandigarh-tricity"]);
    });
});

describe("placesOf", () => {
    it("lists cities with at least two studios alongside metros", () => {
        const places = placesOf([studio({ locationValue: "Delhi" }), studio({ locationValue: "Delhi" }), studio({ locationValue: "Noida" })]);
        expect(places.cities.map((entry) => entry.slug)).toEqual(["delhi"]);
        expect(places.metros.map((entry) => entry.slug)).toEqual(["delhi-ncr"]);
    });
});
