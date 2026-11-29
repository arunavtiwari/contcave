import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ResultView } from "@/lib/search/types";
import type { ConversationState } from "@/lib/spot/store";
import { resolveStudioId, runTool } from "@/lib/spot/tools";
import type { SpotEvent } from "@/lib/spot/types";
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
vi.mock("@/lib/spot/planner", () => ({ draftPlan: vi.fn() }));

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
    const events: SpotEvent[] = [];
    const run = await runTool("search_studios", { city: "Delhi" }, {
        state,
        customerText: "podcast studios in south delhi",
        signal: new AbortController().signal,
        turnCards: [],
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

const ID_A = "aaaaaaaaaaaaaaaaaaaaaaaa";
const ID_B = "bbbbbbbbbbbbbbbbbbbbbbbb";

const contextWithSearch = () => ({
    state: {
        brief: {},
        history: [
            { role: "tool", tool_call_id: "t1", content: JSON.stringify({ studios: [{ card_position: 1, id: ID_A }, { card_position: 2, id: ID_B }] }) },
            { role: "tool", tool_call_id: "t2", content: JSON.stringify({ saved: true }) },
        ],
    } as unknown as ConversationState,
    customerText: "",
    signal: new AbortController().signal,
    turnCards: [],
    emit: () => undefined,
});

describe("resolveStudioId", () => {
    it("turns a card number from the latest search into that studio's id", () => {
        const ctx = contextWithSearch();
        expect(resolveStudioId("2", ctx)).toBe(ID_B);
        expect(resolveStudioId("#1", ctx)).toBe(ID_A);
    });

    it("passes a real id through unchanged", () => {
        expect(resolveStudioId(ID_A, contextWithSearch())).toBe(ID_A);
    });

    it("rejects a mistyped id or a card that wasn't shown, so Spot can correct itself", async () => {
        const ctx = contextWithSearch();
        const mistyped = await runTool("get_studio", { studio_id: "cbe755c22208b7dc769gib6d" }, ctx);
        expect(mistyped).toMatchObject({ ok: false, rejected: true });
        const missingCard = await runTool("get_studio", { studio_id: "5" }, ctx);
        expect(missingCard).toMatchObject({ ok: false, rejected: true, error: "There is no card 5 in the latest search. Search again." });
    });
});

describe("update_brief", () => {
    it("refuses a date that has passed instead of saving it, and marks the call as bad input", async () => {
        const ctx = contextWithSearch();
        const run = await runTool("update_brief", { city: "Delhi", date: "2020-01-05" }, ctx);
        expect(run).toMatchObject({ ok: false, rejected: true });
        expect(run.error).toMatch(/That date has passed/);
        expect(ctx.state.brief).toEqual({});
    });
});
