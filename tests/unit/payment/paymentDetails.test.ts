import { describe, expect, it } from "vitest";

import { gstinCheckCharacter } from "@/lib/invoice/gstin";
import { ownerGstinStateCode } from "@/lib/payout/paymentForm";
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
            expect(paymentDetailsFormSchema.safeParse({ ...details, gstin, pan: "ABCDE1234F" }).success, String(gstin)).toBe(true);
            expect(paymentDetailsSchema.safeParse({ ...details, gstin }).success, String(gstin)).toBe(true);
        }
    });

    it("reject a malformed GSTIN", () => {
        expect(paymentDetailsFormSchema.safeParse({ ...details, gstin: "29ABC" }).success).toBe(false);
        expect(paymentDetailsSchema.safeParse({ ...details, gstin: "29ABC" }).success).toBe(false);
    });

    it("require a PAN from owners without a GSTIN, and check its format", () => {
        expect(paymentDetailsFormSchema.safeParse({ ...details, gstin: "" }).success).toBe(false);
        expect(paymentDetailsFormSchema.safeParse({ ...details, gstin: "", pan: "ABCDE1234" }).success).toBe(false);
        expect(paymentDetailsFormSchema.safeParse({ ...details, gstin: "", pan: "abcde1234f" }).success).toBe(true);
        expect(paymentDetailsFormSchema.safeParse({ ...details, gstin: "", pan: "******234F" }).success).toBe(true);
        expect(paymentDetailsSchema.safeParse({ ...details, pan: "BADPAN" }).success).toBe(false);
    });

    it("store the GSTIN's state code beside it, and clear it with the GSTIN", () => {
        expect(ownerGstinStateCode(" 29abcde1234f1z5 ")).toBe("29");
        expect(ownerGstinStateCode("07 AAAAA0000A1Z4")).toBe("07");
        expect(ownerGstinStateCode("")).toBeNull();
        expect(ownerGstinStateCode(null)).toBeNull();
        expect(ownerGstinStateCode(undefined)).toBeNull();
    });

    it("check a GSTIN's state code and check digit", () => {
        const first14 = "29ABCDE1234F1Z";
        const valid = first14 + gstinCheckCharacter(first14);
        const wrongCheck = first14 + (valid.endsWith("0") ? "1" : "0");
        expect(paymentDetailsSchema.safeParse({ ...details, gstin: valid }).success).toBe(true);
        expect(paymentDetailsSchema.safeParse({ ...details, gstin: wrongCheck }).error?.issues[0].message).toMatch(/check digit/);
        expect(paymentDetailsSchema.safeParse({ ...details, gstin: "99ABCDE1234F1Z5" }).error?.issues[0].message).toMatch(/state code/);
    });
});
