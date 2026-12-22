import { describe, expect, it } from "vitest";

import { computePayoutBreakdown } from "@/lib/payout/breakdown";
import { CANCELLATION_COMMISSION } from "@/lib/payout/commission";
import { gstStudioPayoutFields, legacyPayoutFields, payoutGstOwner } from "@/lib/payout/ownerPayout";

const registered = { companyName: "Studio LLP", gstin: "07ABCDE1234F1Z2", companyAddress: null };

describe("payoutGstOwner", () => {
    it("keeps the GST status recorded when the payment was received, even if the owner registered later", () => {
        expect(payoutGstOwner({ gstOwnedBy: "ARKANET", payoutAmountToOwner: 880 }, registered)).toBe("ARKANET");
        expect(payoutGstOwner({ gstOwnedBy: "STUDIO", payoutAmountToOwner: 1060 }, null)).toBe("STUDIO");
    });

    it("uses the owner's current status for a payment that was never recorded", () => {
        expect(payoutGstOwner(null, registered)).toBe("STUDIO");
        expect(payoutGstOwner(null, null)).toBe("ARKANET");
    });

    it("does not trust the schema's default status on a row whose payout was never worked out", () => {
        expect(payoutGstOwner({ gstOwnedBy: "STUDIO", payoutAmountToOwner: null }, null)).toBe("ARKANET");
    });
});

describe("legacyPayoutFields", () => {
    it("pays the GST to the studio only when the studio owns it", () => {
        expect(legacyPayoutFields("STUDIO", { amount: 1180 })).toMatchObject({ gstOwnedBy: "STUDIO", baseAmountBeforeGst: 1000, payoutAmountToOwner: 1060 });
        expect(legacyPayoutFields("ARKANET", { amount: 1180 })).toMatchObject({ gstOwnedBy: "ARKANET", baseAmountBeforeGst: 1000, payoutAmountToOwner: 880 });
    });

    it("pays 30% of the booking value when half is refunded, plus the kept GST when the studio owns it", () => {
        const halfRefunded = { amount: 1180, refundedAmount: 590 };
        expect(legacyPayoutFields("ARKANET", halfRefunded, CANCELLATION_COMMISSION).payoutAmountToOwner).toBe(300);
        expect(legacyPayoutFields("STUDIO", halfRefunded, CANCELLATION_COMMISSION).payoutAmountToOwner).toBe(390);
    });

    it("pays nothing once everything is refunded", () => {
        expect(legacyPayoutFields("STUDIO", { amount: 1180, refundedAmount: 1180 }, CANCELLATION_COMMISSION).payoutAmountToOwner).toBe(0);
    });
});

describe("gstStudioPayoutFields", () => {
    it("records the net payout and its share of what the customer paid", () => {
        const breakdown = computePayoutBreakdown({ baseValue: 2400, collected: 2832, studioGstin: "29ABCFA1234F1ZW", propertyStateCode: "29" });
        expect(gstStudioPayoutFields(breakdown, 2832)).toEqual({
            payoutAmountToOwner: 2477.76,
            payoutPercentToOwner: 87.49,
            gstOwnedBy: "STUDIO",
            baseAmountBeforeGst: 2400,
        });
    });
});
