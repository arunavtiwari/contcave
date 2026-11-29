import { describe, expect, it } from "vitest";

import { ownerPayoutFields, payoutGstOwner } from "@/lib/payout/ownerPayout";

const registered = { companyName: "Studio LLP", gstin: "07ABCDE1234F1Z5", companyAddress: null };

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

describe("ownerPayoutFields", () => {
    it("pays the GST to the studio only when the studio owns it", () => {
        expect(ownerPayoutFields("STUDIO", 1180)).toMatchObject({ gstOwnedBy: "STUDIO", baseAmountBeforeGst: 1000, payoutAmountToOwner: 1060 });
        expect(ownerPayoutFields("ARKANET", 1180)).toMatchObject({ gstOwnedBy: "ARKANET", baseAmountBeforeGst: 1000, payoutAmountToOwner: 880 });
    });
});
