import { describe, expect, it } from "vitest";

import { computePayoutBreakdown, individualTdsBase, individualTdsOwed, payoutStatementLines, payoutSummaryText, readPayoutBreakdown, transactionPayoutBreakdown } from "@/lib/payout/breakdown";

const FIRM_GSTIN = "29ABCFA1234F1ZW";
const INDIVIDUAL_GSTIN = "29ABCPA1234F1ZB";
const HUF_GSTIN = "29ABCHA1234F1ZS";

const gstStudio = (studioGstin: string, extra: Partial<Parameters<typeof computePayoutBreakdown>[0]> = {}) =>
    computePayoutBreakdown({ baseValue: 2400, collected: 2832, studioGstin, propertyStateCode: "29", ...extra });

describe("computePayoutBreakdown for a GST studio", () => {
    it("deducts commission, GST on commission, TCS and TDS from a ₹2,400 booking", () => {
        expect(gstStudio(FIRM_GSTIN)).toMatchObject({
            model: "A_AGENT",
            collected: 2832,
            customerGst: 432,
            commission: 288,
            commissionGst: 51.84,
            tcs: 12,
            tds: 2.4,
            tdsRate: 0.001,
            payout: 2477.76,
        });
    });

    it("deducts no TDS for an individual or HUF within ₹5,00,000 for the year", () => {
        expect(gstStudio(INDIVIDUAL_GSTIN)).toMatchObject({ tds: 0, tdsRate: 0, payout: 2480.16 });
        expect(gstStudio(HUF_GSTIN, { fyGrossSoFar: 497_600 })).toMatchObject({ tds: 0, payout: 2480.16 });
    });

    it("deducts TDS from the booking that takes an individual past ₹5,00,000", () => {
        expect(gstStudio(INDIVIDUAL_GSTIN, { fyGrossSoFar: 497_601 })).toMatchObject({ tds: 2.4, payout: 2477.76 });
        expect(gstStudio(INDIVIDUAL_GSTIN, { fyGrossSoFar: 900_000 })).toMatchObject({ tds: 2.4, payout: 2477.76 });
    });

    it("also takes the TDS on that year's earlier bookings once the limit is passed", () => {
        const b = gstStudio(INDIVIDUAL_GSTIN, { fyGrossSoFar: 497_601, fyUntaxedSoFar: 497_601 });
        expect(b).toMatchObject({ tds: 500, tdsBase: 500_001, tdsCatchUp: 497.6, payout: 1980.16 });
        expect(payoutStatementLines(b).slice(-2)).toEqual([{ label: "TDS 0.1%", amount: -2.4 }, { label: "TDS on earlier bookings this year", amount: -497.6 }]);
        expect(payoutStatementLines(b).reduce((sum, line) => sum + line.amount, 0)).toBeCloseTo(b.payout, 2);
    });

    it("takes no more than the payout and leaves the rest for the next one", () => {
        const small = { baseValue: 400, collected: 472 };
        const b = gstStudio(INDIVIDUAL_GSTIN, { ...small, fyGrossSoFar: 600_000, fyUntaxedSoFar: 600_000 });
        expect(b).toMatchObject({ commission: 48, commissionGst: 8.64, tcs: 2, tdsCatchUp: 412.96, tds: 413.36, tdsBase: 413_360, payout: 0 });
        const left = 600_000 + 400 - b.tdsBase;
        const next = gstStudio(INDIVIDUAL_GSTIN, { fyGrossSoFar: 600_400, fyUntaxedSoFar: left });
        expect(next).toMatchObject({ tdsCatchUp: 187.04, tdsBase: 2400 + left });
        expect(b.tds + next.tds).toBeCloseTo((600_400 + 2400) * 0.001, 2);
    });

    it("gives back what two payouts worked out at the same time both took", () => {
        expect(gstStudio(INDIVIDUAL_GSTIN, { fyGrossSoFar: 600_000, fyUntaxedSoFar: -1000 })).toMatchObject({ tds: 1.4, tdsBase: 1400, tdsCatchUp: 0 });
        expect(gstStudio(INDIVIDUAL_GSTIN, { fyGrossSoFar: 600_000, fyUntaxedSoFar: -5000 })).toMatchObject({ tds: 0, tdsBase: 0, tdsCatchUp: 0 });
    });

    it("never catches up for a firm, which has no limit", () => {
        expect(gstStudio(FIRM_GSTIN, { fyGrossSoFar: 600_000, fyUntaxedSoFar: 600_000 })).toMatchObject({ tds: 2.4, tdsCatchUp: 0 });
    });

    it("always deducts TDS for a firm or company, whatever the year's total", () => {
        expect(gstStudio(FIRM_GSTIN, { fyGrossSoFar: 0 }).tds).toBe(2.4);
    });

    it("takes a commission percent so partial cancellations and no-shows can keep 20%", () => {
        expect(gstStudio(FIRM_GSTIN, { commissionPct: 0.2 })).toMatchObject({ commission: 480, commissionGst: 86.4, tcs: 12, tds: 2.4, payout: 2251.2 });
    });

    it("splits what the customer actually paid into base value and GST", () => {
        const b = computePayoutBreakdown({ baseValue: 1000 / 1.18, collected: 1000, studioGstin: FIRM_GSTIN, propertyStateCode: "29" });
        expect(b).toMatchObject({ baseValue: 847.46, customerGst: 152.54, collected: 1000 });
        expect(b.payout).toBe(Math.round((1000 - b.commission - b.commissionGst - b.tcs - b.tds) * 100) / 100);
    });

    it("keeps the offline result when no paid amount is given", () => {
        expect(computePayoutBreakdown({ baseValue: 2400, studioGstin: FIRM_GSTIN, propertyStateCode: "29" })).toMatchObject({ collected: 2832, customerGst: 432, payout: 2477.76 });
    });
});

describe("computePayoutBreakdown for legacy offline bookings (as at ac0fe50)", () => {
    const legacy = (commissionPct: number) => computePayoutBreakdown({ baseValue: 2400, studioGstin: FIRM_GSTIN, propertyStateCode: "29", commissionPct });

    it("is never floored or capped, even when the admin's commission is over 98%", () => {
        expect(legacy(0.99)).toMatchObject({ commission: 2376, commissionGst: 427.68, tcs: 12, tds: 2.4, payout: 13.92, contcaveKeeps: 2376, gstWeRemit: 427.68 });
        expect(legacy(1)).toMatchObject({ commission: 2400, commissionGst: 432, tcs: 12, tds: 2.4, payout: -14.4, contcaveKeeps: 2400, commissionBase: 2400 });
        expect(legacy(1.5)).toMatchObject({ commission: 3600, commissionGst: 648, payout: -1430.4 });
    });

    it("matches the pre-V2 formula for every commission percent", () => {
        for (const pct of [0, 0.12, 0.5, 0.98, 0.985, 0.99, 1]) {
            const b = legacy(pct);
            const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
            const commission = round2(2400 * pct);
            const commissionGst = round2(commission * 0.18);
            expect(b.payout, String(pct)).toBe(round2(2832 - commission - commissionGst - 12 - 2.4));
        }
    });

    it("leaves a non-GST legacy booking's result unchanged", () => {
        expect(computePayoutBreakdown({ baseValue: 2400, studioGstin: null, propertyStateCode: "29", commissionPct: 0.99, studioPan: "ABCPA1234F" }))
            .toMatchObject({ model: "B_PRINCIPAL", studioAmount: 24, tds: 0, payout: 24, contcaveKeeps: 2376 });
    });
});

describe("individualTdsBase", () => {
    it("is zero up to and including ₹5,00,000 for the year", () => {
        expect(individualTdsBase(0, 2400)).toBe(0);
        expect(individualTdsBase(497_600, 2400)).toBe(0);
    });

    it("is this booking's value once the year passes ₹5,00,000", () => {
        expect(individualTdsBase(497_601, 2400)).toBe(2400);
        expect(individualTdsBase(600_000, 2400)).toBe(2400);
    });

    it("adds the earlier value that bore no TDS, and says what is still owed", () => {
        expect(individualTdsBase(600_000, 2400, 100_000)).toBe(102_400);
        expect(individualTdsOwed(600_000, 100_000)).toBe(100);
        expect(individualTdsOwed(500_000, 500_000)).toBe(0);
        expect(individualTdsOwed(600_000, 0)).toBe(0);
    });
});

describe("readPayoutBreakdown", () => {
    it("reads a breakdown stored as JSON", () => {
        const b = gstStudio(FIRM_GSTIN);
        expect(readPayoutBreakdown(JSON.parse(JSON.stringify(b)))).toEqual(b);
    });

    it("reads one stored before the TDS base was kept", () => {
        const { tdsBase: _base, tdsCatchUp: _catchUp, ...old } = gstStudio(FIRM_GSTIN);
        expect(readPayoutBreakdown(old)).toMatchObject({ tdsBase: 2400, tdsCatchUp: 0 });
        expect(readPayoutBreakdown({ ...old, tds: 0 })).toMatchObject({ tdsBase: 0, tdsCatchUp: 0 });
    });

    it("reads the breakdown stored on a transaction's metadata", () => {
        const b = gstStudio(FIRM_GSTIN);
        expect(transactionPayoutBreakdown({ reservationId: "r", payoutBreakdown: b })).toEqual(b);
        expect(transactionPayoutBreakdown({ reservationId: "r" })).toBeNull();
        expect(transactionPayoutBreakdown(null)).toBeNull();
    });

    it("rejects anything that is not a breakdown", () => {
        expect(readPayoutBreakdown(null)).toBeNull();
        expect(readPayoutBreakdown([])).toBeNull();
        expect(readPayoutBreakdown({ model: "X", payout: 1 })).toBeNull();
        expect(readPayoutBreakdown({ ...gstStudio(FIRM_GSTIN), tds: "2.4" })).toBeNull();
    });
});

describe("payoutStatementLines", () => {
    it("adds up to the net payout", () => {
        const b = gstStudio(FIRM_GSTIN);
        const lines = payoutStatementLines(b);
        expect(lines.map((line) => line.label)).toEqual(["Booking value", "GST 18%", "Commission 12%", "GST on commission", "TCS 0.5%", "TDS 0.1%"]);
        expect(Math.round(lines.reduce((sum, line) => sum + line.amount, 0) * 100) / 100).toBe(b.payout);
    });
});

describe("payoutSummaryText", () => {
    it("puts every line on one line for WhatsApp", () => {
        expect(payoutSummaryText(gstStudio(FIRM_GSTIN))).toBe(
            "Rs. 2477.76 (booking value Rs. 2400.00 + GST 18% Rs. 432.00, less Commission 12% Rs. 288.00, GST on commission Rs. 51.84, TCS 0.5% Rs. 12.00, TDS 0.1% Rs. 2.40)",
        );
    });
});
