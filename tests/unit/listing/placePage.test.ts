import { describe, expect, it, vi } from "vitest";

import { placesOf } from "@/lib/listing/cities";
import { type PlacePage, resolvePlaceRoute } from "@/lib/listing/placePage";

import { studio } from "./placeFixtures";

vi.mock("next/cache", () => ({ unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/lib/prismadb", () => ({ default: {} }));
vi.mock("@/lib/listing/service", () => ({ ListingService: {} }));

const places = placesOf([
    studio({ title: "Big Loft", price: 1500, carpetArea: 2400, maximumPax: 20, instantBooking: true, minimumBookingHours: 1 }),
    studio({ title: "Crowd Hall", price: 900, carpetArea: 800, maximumPax: 60, minimumBookingHours: 3 }),
    studio({ title: "Corner Room", price: 1200, carpetArea: 400, minimumBookingHours: 2 }),
    studio({ title: "Curated Spot", price: 500, listingType: "CURATED" }),
    studio({ locationValue: "Noida", venueTypes: ["Event Space"] }),
    studio({ locationValue: "Noida", venueTypes: ["Event Space"] }),
    studio({ locationValue: "Gurugram", venueTypes: ["Event Space"] }),
]);

const pageOf = (slug: string, category: string | null = null): PlacePage => {
    const route = resolvePlaceRoute(places, slug, category);
    if (!route || !("page" in route)) throw new Error(`Expected a page for ${slug}`);
    return route.page;
};

describe("resolvePlaceRoute", () => {
    it("serves a published city and its published categories", () => {
        expect(pageOf("delhi").path).toBe("/studios/delhi");
        expect(pageOf("delhi", "podcast-studios").path).toBe("/studios/delhi/podcast-studios");
    });

    it("redirects mixed-case and padded slugs to the canonical page", () => {
        expect(resolvePlaceRoute(places, "Delhi", null)).toEqual({ redirect: "/studios/delhi" });
        expect(resolvePlaceRoute(places, "DELHI", "podcast-studios")).toEqual({ redirect: "/studios/delhi/podcast-studios" });
        expect(resolvePlaceRoute(places, "Delhi-NCR", null)).toEqual({ redirect: "/studios/delhi-ncr" });
    });

    it("sends unpublished categories to the metro category page, else to the city page", () => {
        expect(resolvePlaceRoute(places, "noida", "event-spaces")).toEqual({ redirect: "/studios/delhi-ncr/event-spaces" });
        expect(resolvePlaceRoute(places, "delhi", "event-spaces")).toEqual({ redirect: "/studios/delhi-ncr/event-spaces" });
        expect(resolvePlaceRoute(places, "noida", "green-screen-studios")).toEqual({ redirect: "/studios/noida" });
    });

    it("sends a metro member too small for its own page to the metro", () => {
        expect(resolvePlaceRoute(places, "gurugram", null)).toEqual({ redirect: "/studios/delhi-ncr" });
    });

    it("returns nothing for unknown places and categories", () => {
        expect(resolvePlaceRoute(places, "atlantis", null)).toBeNull();
        expect(resolvePlaceRoute(places, "delhi", "not-a-category")).toBeNull();
    });
});

describe("place page copy", () => {
    const delhi = pageOf("delhi");

    it("writes titles and the description from the studios on the page", () => {
        expect(delhi.copy.titles[0]).toBe("Book Studios on Rent in Delhi from ₹900/hr");
        expect(delhi.copy.description).toBe("Book 4 studios on rent in Delhi by the hour, from ₹900/hr. Compare podcast studios by size, capacity and price on ContCave.");
        expect(delhi.copy.heading).toEqual({ lead: "Book Studios", place: "in Delhi" });
    });

    it("summarises size, verification and instant booking", () => {
        expect(delhi.copy.intro).toContain("Spaces range from 400 to 2,400 sq ft, and the biggest hold up to 60 people.");
        expect(delhi.copy.intro).toContain("3 are verified by their owners and 1 is curated by ContCave.");
        expect(delhi.copy.instantNote).toBe("1 studio here confirms the moment you pay; the rest confirm once the host accepts.");
    });

    it("lists the headline facts", () => {
        expect(delhi.facts).toEqual([
            { value: "4", label: "Spaces" },
            { value: "₹900", label: "From per hour" },
            { value: "2,400", label: "Sq ft, largest" },
            { value: "60", label: "People, max" },
        ]);
    });

    it("answers the FAQs from the same numbers", () => {
        const answers = Object.fromEntries(delhi.faqs.map((faq) => [faq.question, faq.answer]));
        expect(answers["How much does it cost to rent a studio in Delhi?"]).toContain("start at ₹900/hr, and half of them cost ₹1,200/hr or less");
        expect(answers["Can I book a studio in Delhi by the hour?"]).toBe(
            "Yes. 3 verified studios are booked and paid for online by the hour. Minimum bookings range from 1 to 3 hours. 1 of them confirms instantly; the rest confirm once the host accepts your request. The 1 curated listing is booked through the ContCave team on WhatsApp."
        );
        expect(answers["What is the largest studio in Delhi?"]).toBe("Big Loft is the largest at 2,400 sq ft, and Crowd Hall holds the most people (up to 60).");
        expect(answers["Are the studios on ContCave verified?"]).toMatch(/^3 are verified listings: /);
    });

    it("agrees the verb with how many studios confirm instantly", () => {
        const instant = placesOf([
            studio({ locationValue: "Pune", instantBooking: true }),
            studio({ locationValue: "Pune", instantBooking: true }),
            studio({ locationValue: "Pune" }),
        ]);
        const route = resolvePlaceRoute(instant, "pune", null);
        if (!route || !("page" in route)) throw new Error("Expected a page for pune");
        expect(route.page.copy.instantNote).toBe("2 studios here confirm the moment you pay; the rest confirm once the host accepts.");
        expect(route.page.faqs.find((faq) => faq.question.startsWith("Can I book"))?.answer).toContain("2 of them confirm instantly;");
    });

    it("describes a metro by its member cities", () => {
        const ncr = pageOf("delhi-ncr");
        expect(ncr.entry.cities).toEqual(["Delhi", "Noida", "Gurugram"]);
        expect(ncr.copy.badge).toBe("Delhi, Noida and Gurugram");
        const cities = ncr.faqs.find((faq) => faq.question === "Which cities in Delhi NCR have studios?");
        expect(cities?.answer).toMatch(/^ContCave lists 4 in Delhi.*, 2 in Noida.* and 1 in Gurugram.*\.$/);
    });
});
