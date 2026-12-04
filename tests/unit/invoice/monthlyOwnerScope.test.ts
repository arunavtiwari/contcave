import { describe, expect, it } from "vitest";

import { billOfSupplyPlaceOfSupply, commissionEventWhere, legacyMonthlyDocumentFor, monthlyBillableReservationWhere, monthlyInvoiceTypeFor } from "@/lib/invoice/monthlyOwnerScope";

describe("bill of supply place of supply (IGST s.12(3))", () => {
    it("names the studio's state, once per state", () => {
        expect(billOfSupplyPlaceOfSupply(["07", "07"], "India")).toBe("Delhi (07)");
        expect(billOfSupplyPlaceOfSupply(["09", null, "07"], "India")).toBe("Delhi (07), Uttar Pradesh (09)");
    });

    it("falls back to the owner's location when no studio state is recorded", () => {
        expect(billOfSupplyPlaceOfSupply([null, undefined, "99"], "India")).toBe("India");
    });
});

describe("monthly owner scope", () => {
    it("bills GST studios on the commission invoice and everyone else on a bill of supply", () => {
        expect(monthlyInvoiceTypeFor("STUDIO")).toBe("OWNER_MONTHLY_COMMISSION_INVOICE");
        expect(monthlyInvoiceTypeFor("ARKANET")).toBe("OWNER_MONTHLY_BILL_OF_SUPPLY");
        expect(monthlyInvoiceTypeFor(null)).toBe("OWNER_MONTHLY_BILL_OF_SUPPLY");
    });

    it("bills every live booking that was paid out (completed, no-show or a cancellation that kept a fee) and started in the period", () => {
        const period = { periodStart: new Date("2026-10-01T00:00:00Z"), periodEnd: new Date("2026-10-31T23:59:59Z") };
        expect(monthlyBillableReservationWhere(period)).toEqual({
            markedForDeletion: false,
            AND: [{
                OR: [
                    { status: { in: ["COMPLETED", "NO_SHOW"] } },
                    { status: { in: ["CANCELLED", "PARTIALLY_REFUNDED"] }, cancelledAt: { not: null } },
                ],
            }],
            startDate: { gte: period.periodStart, lte: period.periodEnd },
        });
    });
});

describe("V2 commission month (plan 8)", () => {
    it("counts a booking in the month a customer tax invoice, supplementary invoice or credit note is issued, whatever its start date", () => {
        const october = { periodStart: new Date("2026-09-30T18:30:00.000Z"), periodEnd: new Date("2026-10-31T18:29:59.999Z") };
        expect(commissionEventWhere(october)).toEqual({
            documentType: { in: ["CUSTOMER_STUDIO_TAX_INVOICE", "SUPPLEMENTARY_INVOICE", "CREDIT_NOTE"] },
            recipientType: "CUSTOMER",
            issuedAt: { gte: october.periodStart, lte: october.periodEnd },
        });
    });

    it("keeps V2 GST-studio bookings off the legacy monthly documents and V2 non-GST bookings on the bill of supply", () => {
        expect(legacyMonthlyDocumentFor({ gstOwnedBy: "STUDIO", reservation: { invoiceFlow: "V2", sellerType: "STUDIO" } })).toBeNull();
        expect(legacyMonthlyDocumentFor({ gstOwnedBy: "ARKANET", reservation: { invoiceFlow: "V2", sellerType: "ARKANET" } })).toBe("OWNER_MONTHLY_BILL_OF_SUPPLY");
        expect(legacyMonthlyDocumentFor({ gstOwnedBy: "STUDIO", reservation: { invoiceFlow: null, sellerType: null } })).toBe("OWNER_MONTHLY_COMMISSION_INVOICE");
    });
});
