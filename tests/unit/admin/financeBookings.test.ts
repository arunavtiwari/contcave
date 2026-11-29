import { describe, expect, it } from "vitest";

import {
    FINANCE_MONTH_COUNT,
    financeMonthOptions,
    isMonthClosed,
    monthLabel,
    referenceInFollowingMonth,
    resolveFinanceMonth,
    shiftMonth,
} from "@/lib/admin/financeMonth";
import {
    groupBookingsByOwner,
    monthlyDocumentState,
    type OwnerBooking,
    ownerGstStatus,
    pageOwnerGroups,
} from "@/lib/admin/financeOwnerGroups";

describe("finance month", () => {
    it("shifts across year boundaries", () => {
        expect(shiftMonth("2026-01", -1)).toBe("2025-12");
        expect(shiftMonth("2026-12", 1)).toBe("2027-01");
        expect(shiftMonth("2026-11", -23)).toBe("2024-12");
    });

    it("offers the current month and the months before it, newest first", () => {
        const options = financeMonthOptions("2026-11");
        expect(options).toHaveLength(FINANCE_MONTH_COUNT);
        expect(options.slice(0, 3)).toEqual(["2026-11", "2026-10", "2026-09"]);
    });

    it("defaults to the last completed month for a missing, malformed, future or too old month", () => {
        for (const requested of [undefined, "", "2026-13", "2026-1", "nonsense", ["2026-10"], "2026-12", "2020-01"]) {
            expect(resolveFinanceMonth(requested, "2026-11"), String(requested)).toBe("2026-10");
        }
        expect(resolveFinanceMonth("2026-11", "2026-11")).toBe("2026-11");
        expect(resolveFinanceMonth("2025-03", "2026-11")).toBe("2025-03");
        expect(resolveFinanceMonth(undefined, "2026-01")).toBe("2025-12");
    });

    it("treats only months before the current one as closed", () => {
        expect(isMonthClosed("2026-10", "2026-11")).toBe(true);
        expect(isMonthClosed("2026-11", "2026-11")).toBe(false);
    });

    it("picks a reference instant inside the following month in IST", () => {
        expect(referenceInFollowingMonth("2026-10").toISOString()).toBe("2026-11-01T12:00:00.000Z");
        expect(referenceInFollowingMonth("2026-12").toISOString()).toBe("2027-01-01T12:00:00.000Z");
    });

    it("labels a month by name", () => {
        expect(monthLabel("2026-10")).toBe("October 2026");
    });
});

const booking = (overrides: Partial<OwnerBooking<string>> & { row: string }): OwnerBooking<string> => ({
    ownerId: "owner-a",
    ownerName: "Asha",
    listingId: "studio-1",
    amount: 1000,
    startDate: new Date("2026-10-10T05:00:00Z"),
    gstOwnedBy: "STUDIO",
    ...overrides,
});

describe("groupBookingsByOwner", () => {
    const groups = groupBookingsByOwner([
        booking({ row: "a-late", startDate: new Date("2026-10-20T05:00:00Z"), listingId: "studio-2", amount: 500 }),
        booking({ row: "z-1", ownerId: "owner-z", ownerName: "zubin", gstOwnedBy: "ARKANET" }),
        booking({ row: "a-early", startDate: new Date("2026-10-02T05:00:00Z") }),
        booking({ row: "b-1", ownerId: "owner-b", ownerName: "Bela", gstOwnedBy: null, amount: 250 }),
        booking({ row: "a-mid", amount: 1500 }),
    ]);

    it("makes one group per owner, sorted by name regardless of case", () => {
        expect(groups.map((group) => group.ownerName)).toEqual(["Asha", "Bela", "zubin"]);
    });

    it("counts studios and bookings and totals the amount", () => {
        expect(groups[0]).toMatchObject({ ownerId: "owner-a", studioCount: 2, bookingCount: 3, totalAmount: 3000 });
        expect(groups[1]).toMatchObject({ studioCount: 1, bookingCount: 1, totalAmount: 250 });
    });

    it("orders each owner's bookings by start date", () => {
        expect(groups[0].bookings).toEqual(["a-early", "a-mid", "a-late"]);
    });

    it("returns no groups for a month without bookings", () => {
        expect(groupBookingsByOwner([])).toEqual([]);
    });
});

describe("pageOwnerGroups", () => {
    const groups = ["a", "b", "c", "d", "e"];

    it("pages whole owner groups", () => {
        expect(pageOwnerGroups(groups, 1, 2)).toEqual({ page: 1, groups: ["a", "b"] });
        expect(pageOwnerGroups(groups, 3, 2)).toEqual({ page: 3, groups: ["e"] });
    });

    it("clamps a page beyond the last one or below the first", () => {
        expect(pageOwnerGroups(groups, 9, 2)).toEqual({ page: 3, groups: ["e"] });
        expect(pageOwnerGroups(groups, 0, 2)).toEqual({ page: 1, groups: ["a", "b"] });
        expect(pageOwnerGroups([], 4, 10)).toEqual({ page: 1, groups: [] });
    });
});

describe("ownerGstStatus", () => {
    it("follows the GST ownership recorded on the month's payments", () => {
        expect(ownerGstStatus(["STUDIO", "STUDIO"], false)).toBe("registered");
        expect(ownerGstStatus(["ARKANET"], true)).toBe("unregistered");
        expect(ownerGstStatus(["STUDIO", "ARKANET"], false)).toBe("mixed");
    });

    it("falls back to the owner's saved GST details when no payment records it", () => {
        expect(ownerGstStatus([null], true)).toBe("registered");
        expect(ownerGstStatus([null, null], false)).toBe("unregistered");
        expect(ownerGstStatus(["STUDIO", null], false)).toBe("registered");
    });
});

describe("monthlyDocumentState", () => {
    it("offers the existing monthly document", () => {
        expect(monthlyDocumentState([{ id: "bill", documentType: "OWNER_MONTHLY_BILL_OF_SUPPLY" }], true)).toEqual({
            documents: [{ label: "Bill of supply", href: "/api/documents/invoices/bill?download=1" }],
            pendingLabel: null,
        });
    });

    it("explains a missing document by whether the month has closed", () => {
        expect(monthlyDocumentState([], false)).toEqual({ documents: [], pendingLabel: "Issued after month end" });
        expect(monthlyDocumentState([], true)).toEqual({ documents: [], pendingLabel: "Not issued" });
    });
});
