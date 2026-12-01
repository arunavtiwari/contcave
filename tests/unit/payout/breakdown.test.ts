import { describe, expect, it } from "vitest";

import { computePayoutBreakdown, individualTdsBase, payoutStatementLines, payoutSummaryText, readPayoutBreakdown, transactionPayoutBreakdown } from "@/lib/payout/breakdown";

const FIRM_GSTIN = "29ABCFA1234F1Z5";
const INDIVIDUAL_GSTIN = "29ABCPA1234F1Z5";
const HUF_GSTIN = "29ABCHA1234F1Z5";

const gstStudio = (studioGstin: string, extra: Partial<Parameters<typeof computePayoutBreakdown>[0]> = {}) =>
    computePayoutBreakdown({ baseValue: 2400, collected: 2832, studioGstin, propertyStateCode: "29", ...extra });

describe("computePayoutBreakdown for a GST studio (plan section 5.1)", () => {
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

    it("always deducts TDS for a firm or company, whatever the year's total", () => {
        expect(gstStudio(FIRM_GSTIN, { fyGrossSoFar: 0 }).tds).toBe(2.4);
    });

    it("takes a commission percent so partial cancellations and no-shows can keep 20% (plan section 5.3)", () => {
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

describe("individualTdsBase", () => {
    it("is zero up to and including ₹5,00,000 for the year", () => {
        expect(individualTdsBase(0, 2400)).toBe(0);
        expect(individualTdsBase(497_600, 2400)).toBe(0);
    });

    it("is this booking's value once the year passes ₹5,00,000", () => {
        expect(individualTdsBase(497_601, 2400)).toBe(2400);
        expect(individualTdsBase(600_000, 2400)).toBe(2400);
    });
});

describe("readPayoutBreakdown", () => {
    it("reads a breakdown stored as JSON", () => {
        const b = gstStudio(FIRM_GSTIN);
        expect(readPayoutBreakdown(JSON.parse(JSON.stringify(b)))).toEqual(b);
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
