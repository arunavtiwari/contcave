import { describe, expect, it } from "vitest";

import { fyGrossBefore, type FyGrossTransaction, isDamageCharge } from "@/lib/payout/fyGross";

const txn = (id: string, createdAt: string, amount: number, extra: Partial<FyGrossTransaction> = {}): FyGrossTransaction => ({
    id,
    createdAt: new Date(createdAt),
    amount,
    baseAmountBeforeGst: Math.round((amount / 1.18) * 100) / 100,
    purpose: "BASE_BOOKING",
    metadata: null,
    ...extra,
});

describe("fyGrossBefore", () => {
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

describe("isDamageCharge", () => {
    it("is only a charge marked as damage", () => {
        expect(isDamageCharge({ purpose: "ADDITIONAL_CHARGE", metadata: { type: "DAMAGE" } })).toBe(true);
        expect(isDamageCharge({ purpose: "ADDITIONAL_CHARGE", metadata: { type: "SERVICE" } })).toBe(false);
        expect(isDamageCharge({ purpose: "BASE_BOOKING", metadata: { type: "DAMAGE" } })).toBe(false);
    });
});
