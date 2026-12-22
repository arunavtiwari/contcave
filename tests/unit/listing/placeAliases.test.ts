import { describe, expect, it, vi } from "vitest";

import { placesOf } from "@/lib/listing/cities";
import { resolvePlaceRoute } from "@/lib/listing/placePage";
import { cityNames } from "@/lib/listing/seo";

import { studio } from "./placeFixtures";

vi.mock("next/cache", () => ({ unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/lib/prismadb", () => ({ default: {} }));
vi.mock("@/lib/listing/service", () => ({ ListingService: {} }));

const cityStudios = (locationValue: string, count: number) => Array.from({ length: count }, () => studio({ locationValue }));

describe("city aliases", () => {
    it("knows both names of a city from either one", () => {
        expect(cityNames("bangalore")).toEqual(["Bengaluru", "Bangalore"]);
        expect(cityNames("Bengaluru")).toEqual(["Bengaluru", "Bangalore"]);
        expect(cityNames("Jaipur")).toEqual(["Jaipur"]);
    });

    it("redirects the other name of a city to its page", () => {
        const places = placesOf([...cityStudios("Bengaluru", 2), ...cityStudios("Gurugram", 2)]);
        expect(resolvePlaceRoute(places, "bangalore", null)).toEqual({ redirect: "/studios/bengaluru" });
        expect(resolvePlaceRoute(places, "gurgaon", null)).toEqual({ redirect: "/studios/gurugram" });
    });

    it("redirects the other name of a small metro member to the metro", () => {
        const places = placesOf([...cityStudios("Delhi", 2), ...cityStudios("Gurugram", 1)]);
        expect(resolvePlaceRoute(places, "gurgaon", null)).toEqual({ redirect: "/studios/delhi-ncr" });
    });
});
