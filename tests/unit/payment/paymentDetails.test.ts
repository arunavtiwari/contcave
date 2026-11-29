import { describe, expect, it } from "vitest";

import { paymentDetailsFormSchema, paymentDetailsSchema } from "@/schemas/payment";

const details = {
    accountHolderName: "Test Owner Name",
    bankName: "HDFC Bank",
    accountNumber: "98765432101",
    reAccountNumber: "98765432101",
    ifscCode: "HDFC0001234",
    companyName: "Contcave Studios Pvt Ltd",
};

describe("owner payment details", () => {
    it("accept a missing, empty or masked GSTIN", () => {
        for (const gstin of [undefined, "", "29ABCDE****F1Z5"]) {
            expect(paymentDetailsFormSchema.safeParse({ ...details, gstin }).success, String(gstin)).toBe(true);
            expect(paymentDetailsSchema.safeParse({ ...details, gstin }).success, String(gstin)).toBe(true);
        }
    });

    it("reject a malformed GSTIN", () => {
        expect(paymentDetailsFormSchema.safeParse({ ...details, gstin: "29ABC" }).success).toBe(false);
        expect(paymentDetailsSchema.safeParse({ ...details, gstin: "29ABC" }).success).toBe(false);
    });
});
