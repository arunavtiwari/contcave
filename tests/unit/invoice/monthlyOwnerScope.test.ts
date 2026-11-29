import { describe, expect, it } from "vitest";

import { monthlyBillableReservationWhere, monthlyInvoiceTypeFor } from "@/lib/invoice/monthlyOwnerScope";

describe("monthly owner scope", () => {
    it("bills GST studios on the commission invoice and everyone else on a bill of supply", () => {
        expect(monthlyInvoiceTypeFor("STUDIO")).toBe("OWNER_MONTHLY_COMMISSION_INVOICE");
        expect(monthlyInvoiceTypeFor("ARKANET")).toBe("OWNER_MONTHLY_BILL_OF_SUPPLY");
        expect(monthlyInvoiceTypeFor(null)).toBe("OWNER_MONTHLY_BILL_OF_SUPPLY");
    });

    it("bills every live booking that was paid out (completed or no-show) and started in the period", () => {
        const period = { periodStart: new Date("2026-10-01T00:00:00Z"), periodEnd: new Date("2026-10-31T23:59:59Z") };
        expect(monthlyBillableReservationWhere(period)).toEqual({
            markedForDeletion: false,
            status: { in: ["COMPLETED", "NO_SHOW"] },
            startDate: { gte: period.periodStart, lte: period.periodEnd },
        });
    });
});
