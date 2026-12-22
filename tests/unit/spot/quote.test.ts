import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversationState } from "@/lib/spot/store";
import { runTool } from "@/lib/spot/tools";
import type { SpotEvent } from "@/lib/spot/types";

const LISTING_ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const { checkBookingSlot, findFirst } = vi.hoisted(() => ({ checkBookingSlot: vi.fn(), findFirst: vi.fn() }));

vi.mock("@/lib/prismadb", () => ({ default: { listing: { findFirst } } }));
vi.mock("@/lib/listing/service", () => ({ ListingService: { getPublicListingIds: async (ids: string[]) => ids } }));
vi.mock("@/lib/availability", () => ({ checkBookingSlot, loadDayAvailability: vi.fn() }));
vi.mock("@/lib/search/service", () => ({ searchWithParsedQuery: vi.fn() }));
vi.mock("@/lib/listing/studioCards", () => ({ loadStudioCards: vi.fn() }));
vi.mock("@/lib/spot/planner", () => ({ draftPlan: vi.fn() }));

async function quote(hours: number) {
    const events: SpotEvent[] = [];
    const run = await runTool("quote_booking", { studio_id: LISTING_ID, date: "2027-01-15", start_time: "10:00", hours }, {
        state: { brief: {}, history: [] } as unknown as ConversationState,
        customerText: "",
        signal: new AbortController().signal,
        turnCards: [],
        emit: (event) => events.push(event),
    });
    const cards = events.flatMap((event) => (event.type === "card" && event.card.type === "quote" ? [event.card] : []));
    return { run, card: cards[0] };
}

describe("quote_booking", () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: new Date("2027-01-10T06:00:00.000Z"), toFake: ["Date"] });
        checkBookingSlot.mockResolvedValue(null);
        findFirst.mockResolvedValue({ id: LISTING_ID, slug: "loft", title: "Loft", price: 1000, listingType: "STANDARD", hasSets: false, sets: [] });
        return () => vi.useRealTimers();
    });

    it("bills a part hour as a full hour, as checkout does", async () => {
        const { run, card } = await quote(2.5);
        expect(run.result).toMatchObject({ from: "10:00 AM", to: "12:30 PM", hours: 2.5, billed_hours: 3, subtotal: 3000, gst: 540, total: 3540 });
        expect(card).toMatchObject({ lines: [{ label: "3 hours × ₹1,000", amount: 3000 }], total: 3540 });
    });

    it("bills whole hours as they are", async () => {
        const { run } = await quote(2);
        expect(run.result).toMatchObject({ billed_hours: 2, subtotal: 2000, total: 2360 });
    });
});
