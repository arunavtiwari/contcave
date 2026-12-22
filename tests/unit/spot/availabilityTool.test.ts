import { describe, expect, it, vi } from "vitest";

import { addDaysToDateKey, istDateKey } from "@/lib/booking/dayAvailability";
import type { ConversationState } from "@/lib/spot/store";
import { runTool } from "@/lib/spot/tools";

const { findFirst, getPublicListingIds, loadDayAvailability } = vi.hoisted(() => ({
    findFirst: vi.fn(),
    getPublicListingIds: vi.fn(),
    loadDayAvailability: vi.fn(),
}));

vi.mock("@/lib/search/service", () => ({ searchWithParsedQuery: vi.fn() }));
vi.mock("@/lib/listing/studioCards", () => ({ loadStudioCards: vi.fn() }));
vi.mock("@/lib/prismadb", () => ({ default: { listing: { findFirst } } }));
vi.mock("@/lib/listing/service", () => ({ ListingService: { getPublicListingIds } }));
vi.mock("@/lib/availability", () => ({ checkBookingSlot: vi.fn(), loadDayAvailability }));
vi.mock("@/lib/spot/planner", () => ({ draftPlan: vi.fn() }));

const STUDIO_ID = "aaaaaaaaaaaaaaaaaaaaaaaa";

describe("check_availability", () => {
    it("offers only start times that the booking page can accept", async () => {
        const date = addDaysToDateKey(istDateKey(new Date()), 3);
        getPublicListingIds.mockResolvedValue([STUDIO_ID]);
        findFirst.mockResolvedValue({ id: STUDIO_ID, slug: "studio-a", title: "Studio A", listingType: "STANDARD" });
        loadDayAvailability.mockResolvedValue({
            date,
            hours: { start: 540, end: 1080 },
            closedBy: null,
            closesAt: 1080,
            earliestStart: 540,
            minimumMinutes: 60,
            hasSets: false,
            setIds: [],
            listingBusy: [{ start: 540, end: 617 }],
            setBusy: {},
        });
        const cards: unknown[] = [];

        const run = await runTool("check_availability", { studio_id: STUDIO_ID, date }, {
            state: { brief: {}, history: [] } as unknown as ConversationState,
            customerText: "",
            signal: new AbortController().signal,
            turnCards: [],
            emit: (event) => cards.push(event),
        });

        expect(run.ok).toBe(true);
        expect(cards).toMatchObject([{ card: { type: "availability", windows: [{ from: "10:30 AM", to: "6:00 PM" }] } }]);
    });
});
