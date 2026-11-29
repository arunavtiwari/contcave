import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversationState } from "@/lib/concierge/store";
import { runTool } from "@/lib/concierge/tools";
import type { ConciergeEvent } from "@/lib/concierge/types";
import type { ResultView } from "@/lib/search/types";
import type { StudioFeedItem } from "@/types/listing";

const { searchWithParsedQuery, loadStudioCards } = vi.hoisted(() => ({
    searchWithParsedQuery: vi.fn(),
    loadStudioCards: vi.fn(),
}));

vi.mock("@/lib/search/service", () => ({ searchWithParsedQuery }));
vi.mock("@/lib/listing/studioCards", () => ({ loadStudioCards }));
vi.mock("@/lib/prismadb", () => ({ default: {} }));
vi.mock("@/lib/listing/service", () => ({ ListingService: {} }));
vi.mock("@/lib/availability", () => ({ checkBookingSlot: vi.fn(), loadDayAvailability: vi.fn() }));
vi.mock("@/lib/concierge/planner", () => ({ draftPlan: vi.fn() }));

const result = (id: string, listingType: ResultView["listingType"]): ResultView => ({
    id,
    title: `Studio ${id}`,
    image: null,
    location: "South Delhi",
    href: `/studio/${id}`,
    rating: null,
    reviewCount: 0,
    setName: null,
    estimate: null,
    packageNote: null,
    availability: "Add a date",
    reasons: [],
    caveats: [],
    fallback: false,
    listingType,
});

const card = (id: string) => ({ id, title: `Studio ${id}` }) as StudioFeedItem;

const state = { brief: {}, history: [] } as unknown as ConversationState;

async function search() {
    const events: ConciergeEvent[] = [];
    const run = await runTool("search_studios", { city: "Delhi" }, {
        state,
        customerText: "podcast studios in south delhi",
        signal: new AbortController().signal,
        emit: (event) => events.push(event),
    });
    const shown = events.flatMap((event) => (event.type === "card" && event.card.type === "studios" ? event.card.items : []));
    return { run, shown };
}

describe("search_studios", () => {
    beforeEach(() => {
        searchWithParsedQuery.mockReset();
        loadStudioCards.mockReset();
    });

    it("numbers studios in the order the card shows them", async () => {
        const results = [result("c1", "CURATED"), result("c2", "CURATED"), result("v1", "STANDARD")];
        searchWithParsedQuery.mockResolvedValue({ view: { state: "results", cityLabel: "Delhi", notices: [], results } });
        loadStudioCards.mockResolvedValue([card("v1"), card("c2"), card("c1")]);

        const { run, shown } = await search();

        expect(shown.map((pick) => pick.studio.id)).toEqual(["c1", "c2", "v1"]);
        expect(run.result.studios).toMatchObject([
            { card_position: 1, id: "c1", online_booking: false },
            { card_position: 2, id: "c2", online_booking: false },
            { card_position: 3, id: "v1", online_booking: true },
        ]);
    });

    it("leaves studios without a card out of the result so positions match the cards", async () => {
        const results = [result("gone", "STANDARD"), result("v1", "STANDARD"), result("c1", "CURATED")];
        searchWithParsedQuery.mockResolvedValue({ view: { state: "results", cityLabel: "Delhi", notices: [], results } });
        loadStudioCards.mockResolvedValue([card("v1"), card("c1")]);

        const { run, shown } = await search();

        expect(shown.map((pick) => pick.studio.id)).toEqual(["v1", "c1"]);
        expect(run.result.studios).toMatchObject([
            { card_position: 1, id: "v1" },
            { card_position: 2, id: "c1" },
        ]);
    });
});
