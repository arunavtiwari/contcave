import { describe, expect, it } from "vitest";

import { offerLabel } from "@/lib/search/explain";
import { usableReasons } from "@/lib/search/reasons";
import type { ExplainableResult } from "@/lib/search/service";
import type { ResultFacts, SearchCandidate } from "@/lib/search/types";
import { EMPTY_QUERY, type ParsedQuery } from "@/schemas/search";

const candidate: SearchCandidate = {
    id: "s1",
    slug: "studio",
    title: "Studio",
    imageSrc: ["a.jpg"],
    photoCount: 1,
    locationValue: "Delhi",
    listingType: "STANDARD",
    category: "Shoot Studio",
    price: 1500,
    hasSets: false,
    additionalSetPricingType: null,
    sets: [],
    packages: [],
    type: [],
    venueTypes: [],
    aesthetics: [],
    setFeatures: [],
    facilities: [],
    maximumPax: 10,
    minimumBookingHours: 1,
    instantBooking: false,
    avgReviewRating: null,
    reviewCount: 0,
    carpetArea: null,
    point: null,
    priceRangeMin: null,
    priceRangeMax: null,
};

const facts = (overrides: Partial<ResultFacts> = {}): ResultFacts => ({
    match: { setId: null, setName: null, matchedNeeds: ["Cyclorama"], missingNeeds: [], matchedVibes: [], matchedVenues: [], shootTypeFit: null, coverage: 1 },
    offer: { hours: 1, requestedHours: 1, minimumHours: 1, total: 1750, perHour: 1750, packageTitle: null, packageTotal: null },
    availability: { checked: false, freeDates: [], busyDates: [], windows: [], suggestedStart: null },
    distanceKm: null,
    overBudgetBy: null,
    crewFits: true,
    ...overrides,
});

const parsed: ParsedQuery = { ...EMPTY_QUERY, city: "Delhi", crew: 6, needs: ["Cyclorama"], intent: "search" };
const result = (overrides: Partial<ResultFacts> = {}): ExplainableResult => ({ id: candidate.id, candidate, facts: facts(overrides), score: 1 });

describe("usableReasons", () => {
    it("drops only the reason that runs too long, keeping the rest", () => {
        const long = "A spacious cyclorama wall that suits every kind of product and fashion shoot you could plan";
        expect(usableReasons([long, "Has a cyclorama for clean backdrops", "Fits your crew of 6"], result(), parsed)).toEqual([
            "Has a cyclorama for clean backdrops",
            "Fits your crew of 6",
        ]);
    });

    it("tidies whitespace and trailing punctuation", () => {
        expect(usableReasons(["  Fits   your crew of 6. "], result(), parsed)).toEqual(["Fits your crew of 6"]);
    });

    it("drops reasons with numbers or features the studio's facts don't support", () => {
        expect(usableReasons(["Fits a crew of 20", "Has a Makeup Vanity"], result(), parsed)).toEqual([]);
    });

    it("leads with the measured distance when an area was searched", () => {
        const near = result({ distanceKm: 1.2 });
        expect(usableReasons(["About 1 km away", "Has a cyclorama"], near, { ...parsed, area: "Pitampura" })).toEqual(["1.2 km from Pitampura", "Has a cyclorama"]);
    });
});

describe("offerLabel", () => {
    it("pluralises hours", () => {
        expect(offerLabel(facts())).toBe("₹1,750 for 1 hr incl. GST");
        expect(offerLabel(facts({ offer: { ...facts().offer, hours: 3, total: 5250 } }))).toBe("₹5,250 for 3 hrs incl. GST");
    });
});
