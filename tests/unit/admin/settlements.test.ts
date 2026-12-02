import { describe, expect, it } from "vitest";

import { monthlyStatement, payoutReference, type PayoutSource, payoutStatement } from "@/lib/admin/settlements";
import { computePayoutBreakdown } from "@/lib/payout/breakdown";

const source = (overrides: Partial<PayoutSource> = {}): PayoutSource => ({
    id: "t1",
    amount: 1180,
    baseAmountBeforeGst: 1000,
    payoutAmountToOwner: 880,
    payoutPercentToOwner: 88,
    payoutDoneAt: new Date("2026-11-03T06:00:00.000Z"),
    payoutDueAt: null,
    cfOrderId: "order_1",
    metadata: null,
    bookingId: "BKG-1",
    bookingDate: new Date("2026-11-01T00:00:00.000Z"),
    studioName: "Studio",
    ownerId: "o1",
    ownerName: "Owner",
    ...overrides,
});

describe("payoutStatement", () => {
    it("lists a GST studio's deductions from the stored breakdown and nets off a recovery", () => {
        const breakdown = computePayoutBreakdown({ baseValue: 1000, collected: 1180, studioGstin: "29ABCCA1234F1Z5", propertyStateCode: "29" });
        const statement = payoutStatement(source({
            payoutAmountToOwner: breakdown.payout,
            metadata: { payoutBreakdown: breakdown, recoveryDeductions: [{ recoveryId: "r1", amount: 100 }], manualPayout: { reference: "UTR123" } },
        }));
        expect(statement.lines.map((line) => line.label)).toEqual(["Booking value", "GST 18%", "Commission 12%", "GST on commission", "TCS 0.5%", "TDS 0.1%", "Recovery"]);
        expect(statement).toMatchObject({ bookingValue: 1000, gst: 180, commission: 120, commissionGst: 21.6, tcs: 5, tds: 1, recovery: 100, reference: "UTR123" });
        expect(statement.netPaid).toBe(Math.round((breakdown.payout - 100) * 100) / 100);
        expect(statement.lines.reduce((sum, line) => sum + line.amount, 0)).toBeCloseTo(statement.netPaid, 2);
    });

    it("shows the difference when the recorded payout differs from its breakdown, so the lines still add up", () => {
        const breakdown = computePayoutBreakdown({ baseValue: 1000, collected: 1180, studioGstin: "29ABCCA1234F1Z5", propertyStateCode: "29" });
        const statement = payoutStatement(source({ payoutAmountToOwner: 0, metadata: { payoutBreakdown: breakdown } }));
        expect(statement.lines.at(-1)).toEqual({ label: "Adjustment to the recorded payout", amount: -breakdown.payout });
        expect(statement.netPaid).toBe(0);
        expect(statement.lines.reduce((sum, line) => sum + line.amount, 0)).toBeCloseTo(0, 2);
    });

    it("shows a legacy offline booking as settled outside ContCave from its own breakdown, with no balancing line", () => {
        const breakdown = computePayoutBreakdown({ baseValue: 2400, collected: 2832, studioGstin: "29ABCCA1234F1Z5", propertyStateCode: "29" });
        const statement = payoutStatement(source({ payoutAmountToOwner: 0, payoutPercentToOwner: 0, cfOrderId: null, metadata: { offline: true, payoutBreakdown: breakdown } }));
        expect(statement).toMatchObject({ settledOutside: true, reference: "Settled outside ContCave", netPaid: breakdown.payout });
        expect(statement.lines.map((line) => line.label)).not.toContain("Adjustment to the recorded payout");
        expect(statement.lines.reduce((sum, line) => sum + line.amount, 0)).toBeCloseTo(statement.netPaid, 2);
    });

    it("pays a non-GST studio its share less TDS, without the customer's GST or GST on commission", () => {
        const breakdown = computePayoutBreakdown({ baseValue: 2400, collected: 2832, studioGstin: null, propertyStateCode: "29", nonGstModel: "principal", commissionPct: 0.12 });
        const statement = payoutStatement(source({ payoutAmountToOwner: 0, payoutPercentToOwner: 0, metadata: { offline: true, payoutBreakdown: breakdown } }));
        expect(statement.lines).toEqual([
            { label: "Booking value", amount: 2400 },
            { label: "ContCave share", amount: -288 },
            { label: "TDS", amount: -0 },
        ]);
        expect(statement).toMatchObject({ settledOutside: true, gst: 0, commission: 288, commissionGst: 0, netPaid: 2112 });
    });

    it("shows ContCave's share for a payout without a breakdown", () => {
        const statement = payoutStatement(source());
        expect(statement.lines).toEqual([
            { label: "Booking value", amount: 1000 },
            { label: "GST 18%", amount: 180 },
            { label: "ContCave share", amount: -300 },
        ]);
        expect(statement.netPaid).toBe(880);
        expect(payoutReference(source())).toBe("Cashfree split, order order_1");
    });
});

describe("monthlyStatement", () => {
    it("adds up the month's payouts and ties commission to the invoice", () => {
        const breakdown = computePayoutBreakdown({ baseValue: 1000, collected: 1180, studioGstin: "29ABCCA1234F1Z5", propertyStateCode: "29" });
        const payouts = [payoutStatement(source({ metadata: { payoutBreakdown: breakdown }, payoutAmountToOwner: breakdown.payout })), payoutStatement(source({ id: "t2", metadata: { payoutBreakdown: breakdown }, payoutAmountToOwner: breakdown.payout }))];
        const statement = monthlyStatement({ ownerId: "o1", ownerName: "Owner" }, payouts, [{ id: "i1", number: "CCM-1", taxableValue: 250, gstAmount: 45, total: 295 }]);
        expect(statement).toMatchObject({ bookingValue: 2000, commission: 240, commissionGst: 43.2, tcs: 10, tds: 2, commissionDifference: 10 });
        expect(monthlyStatement({ ownerId: "o1", ownerName: "Owner" }, payouts, []).commissionDifference).toBeNull();
    });

    it("ties to every commission document of the month and leaves out bookings settled outside ContCave", () => {
        const breakdown = computePayoutBreakdown({ baseValue: 1000, collected: 1180, studioGstin: "29ABCCA1234F1Z5", propertyStateCode: "29" });
        const paid = payoutStatement(source({ metadata: { payoutBreakdown: breakdown }, payoutAmountToOwner: breakdown.payout }));
        const outside = payoutStatement(source({ id: "t2", payoutAmountToOwner: 0, metadata: { offline: true, payoutBreakdown: breakdown } }));
        const statement = monthlyStatement({ ownerId: "o1", ownerName: "Owner" }, [paid, outside], [
            { id: "i1", number: "CCM-2627-010", taxableValue: 100, gstAmount: 18, total: 118 },
            { id: "i2", number: "CC-2627-200", taxableValue: 50, gstAmount: 9, total: 59 },
            { id: "i3", number: "CCN-2627-001", taxableValue: -30, gstAmount: -5.4, total: -35.4 },
        ]);
        expect(statement.payouts).toHaveLength(1);
        expect(statement).toMatchObject({ commission: 120, netPaid: paid.netPaid, commissionDifference: 0 });
    });
});
