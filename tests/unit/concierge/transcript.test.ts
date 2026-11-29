import { describe, expect, it } from "vitest";

import { readTranscript } from "@/lib/concierge/transcript";

const message = (cards: unknown[]) => ({ id: "m1", role: "assistant", text: "Here you go", cards, at: "2026-11-18T10:00:00.000Z" });

const studio = {
    id: "a1",
    slug: "echo-room",
    title: "Echo Room",
    imageSrc: ["https://assets.contcave.com/a.jpg"],
    price: 1500,
    locationValue: "delhi",
    category: "Studio",
    venueTypes: [],
    status: "VERIFIED",
    hasSets: false,
    carpetArea: 900,
    maximumPax: 8,
    listingType: "STANDARD",
    priceRangeMin: null,
    priceRangeMax: null,
    actualLocation: null,
    locality: "Okhla, Delhi",
};

describe("readTranscript", () => {
    it("keeps current studio cards as they are", () => {
        const card = {
            type: "studios",
            notices: ["Add a date to see live availability."],
            items: [{ studio, href: "/studio/echo-room", estimate: "₹1,770 for 1 hr incl. GST", availability: "Likely free 9:00 AM – 9:00 PM", fallback: true }],
        };
        expect(readTranscript([message([card])])[0].cards).toEqual([card]);
    });

    it("drops studio cards saved in an older shape", () => {
        const [read] = readTranscript([
            message([
                {
                    type: "studios",
                    notices: [],
                    items: [{ id: "a1", title: "Echo Room", url: "/studio/echo", image: null, location: "Okhla", estimate: "₹1,500/hr", availability: "", rating: 4.6, bookable: true, fallback: false }],
                },
                { type: "shortlist", url: "/s/abc", count: 3 },
            ]),
        ]);
        expect(read.cards).toEqual([{ type: "shortlist", url: "/s/abc", count: 3 }]);
    });

    it("drops what can't be shown instead of crashing", () => {
        const [read] = readTranscript([
            message([null, { type: "studios" }, { type: "studios", items: [{ studio: { title: "no id", imageSrc: [] }, href: "/x" }] }, { type: "studios", items: [{ studio, href: "" }] }]),
        ]);
        expect(read.cards).toEqual([]);
        expect(readTranscript(null)).toEqual([]);
        expect(readTranscript([{ id: "m2", role: "user", text: "hi", at: "2026-11-18T10:00:00.000Z" }])[0].cards).toEqual([]);
    });
});
