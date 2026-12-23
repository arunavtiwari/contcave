import { describe, expect, it } from "vitest";

import { computePayoutBreakdown, principalBreakdown } from "@/lib/payout/breakdown";
import { type FyGrossTransaction, fyTdsPosition, isDamageCharge } from "@/lib/payout/fyGross";

const fyGrossBefore = (...args: Parameters<typeof fyTdsPosition>) => fyTdsPosition(...args).gross;

const txn = (id: string, createdAt: string, amount: number, extra: Partial<FyGrossTransaction> = {}): FyGrossTransaction => ({
    id,
    createdAt: new Date(createdAt),
    amount,
    baseAmountBeforeGst: Math.round((amount / 1.18) * 100) / 100,
    purpose: "BASE_BOOKING",
    metadata: null,
    ...extra,
});

describe("the year's booking value", () => {
    const current = txn("c", "2026-12-10T10:00:00.000Z", 2832);

    it("sums the booking value paid earlier in the year, before GST", () => {
        expect(fyGrossBefore([txn("a", "2026-04-02T00:00:00.000Z", 2832), txn("b", "2026-11-01T00:00:00.000Z", 1180, { purpose: "EXTENSION" })], current)).toBe(3400);
    });

    it("leaves out this payment, later payments and damage charges", () => {
        const rows = [
            current,
            txn("d", "2026-12-11T00:00:00.000Z", 1180),
            txn("e", "2026-12-01T00:00:00.000Z", 1180, { purpose: "ADDITIONAL_CHARGE", metadata: { type: "DAMAGE" } }),
            txn("f", "2026-12-01T00:00:00.000Z", 1180, { purpose: "ADDITIONAL_CHARGE", metadata: { type: "SERVICE" } }),
        ];
        expect(fyGrossBefore(rows, current)).toBe(1000);
    });

    it("orders payments made at the same instant by id, so recomputing gives the same total", () => {
        const sameTime = txn("b", "2026-12-10T10:00:00.000Z", 1180);
        expect(fyGrossBefore([sameTime], current)).toBe(1000);
        expect(fyGrossBefore([current], sameTime)).toBe(0);
    });

    it("works out the base value when an older row never recorded it", () => {
        expect(fyGrossBefore([txn("a", "2026-05-01T00:00:00.000Z", 2832, { baseAmountBeforeGst: null })], current)).toBe(2400);
    });
});

describe("how much of the year has borne no TDS", () => {
    const paid = (id: string, createdAt: string, baseValue: number, tds: { tds: number; tdsBase: number }) =>
        txn(id, createdAt, baseValue * 1.18, {
            baseAmountBeforeGst: baseValue,
            metadata: { payoutBreakdown: { ...computePayoutBreakdown({ baseValue, studioGstin: "29ABCPA1234F1ZB", propertyStateCode: "29" }), ...tds } },
        });
    const current = txn("c", "2026-12-10T10:00:00.000Z", 2832);
    const early = paid("a", "2026-05-01T00:00:00.000Z", 400_000, { tds: 0, tdsBase: 0 });

    it("counts earlier payments without TDS, with or without a stored breakdown", () => {
        expect(fyTdsPosition([early, txn("b", "2026-06-01T00:00:00.000Z", 118_000)], current)).toEqual({ gross: 500_000, untaxed: 500_000 });
    });

    it("leaves out what an earlier or a later payment already covered", () => {
        const covering = { tds: 402, tdsBase: 402_000 };
        expect(fyTdsPosition([early, paid("b", "2026-06-01T00:00:00.000Z", 2000, covering)], current)).toEqual({ gross: 402_000, untaxed: 0 });
        expect(fyTdsPosition([early, paid("z", "2026-12-20T00:00:00.000Z", 2000, covering)], current)).toEqual({ gross: 400_000, untaxed: 0 });
    });

    it("carries what a small payout couldn't cover, and ignores a later payment's own TDS", () => {
        expect(fyTdsPosition([early, paid("b", "2026-06-01T00:00:00.000Z", 2000, { tds: 100, tdsBase: 100_000 })], current).untaxed).toBe(302_000);
        expect(fyTdsPosition([early, paid("z", "2026-12-20T00:00:00.000Z", 2000, { tds: 2, tdsBase: 2000 })], current).untaxed).toBe(400_000);
    });
});

describe("what counts towards the year", () => {
    const current = txn("c", "2026-12-10T10:00:00.000Z", 2832);

    it("counts a non-GST studio's share, not the whole booking value", () => {
        expect(fyGrossBefore([txn("a", "2026-05-01T00:00:00.000Z", 2832, { gstOwnedBy: "ARKANET" })], current)).toBe(2112);
        const breakdown = principalBreakdown({ baseValue: 1200, collected: 1416, commissionBase: 2400, commissionPct: 0.2, propertyStateCode: "29", pan: null });
        expect(fyTdsPosition([txn("a", "2026-05-01T00:00:00.000Z", 2832, { gstOwnedBy: "ARKANET", metadata: { payoutBreakdown: breakdown } })], current)).toEqual({ gross: 720, untaxed: 0 });
    });

    it("counts pre-V2 bookings towards the limit but never takes their TDS again", () => {
        expect(fyTdsPosition([txn("a", "2026-05-01T00:00:00.000Z", 2832, { legacy: true })], current)).toEqual({ gross: 2400, untaxed: 0 });
    });
});

describe("isDamageCharge", () => {
    it("is only a charge marked as damage", () => {
        expect(isDamageCharge({ purpose: "ADDITIONAL_CHARGE", metadata: { type: "DAMAGE" } })).toBe(true);
        expect(isDamageCharge({ purpose: "ADDITIONAL_CHARGE", metadata: { type: "SERVICE" } })).toBe(false);
        expect(isDamageCharge({ purpose: "BASE_BOOKING", metadata: { type: "DAMAGE" } })).toBe(false);
    });
});
