import { describe, expect, it } from "vitest";

import { paymentFormFields, withoutMaskedFields } from "@/lib/payout/paymentForm";

const formOf = (fields: Record<string, string>) => {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));
  return form;
};

const complete = { accountHolderName: "Asha Rao", bankName: "HDFC", accountNumber: "123456789012", ifscCode: "HDFC0001234" };

describe("withoutMaskedFields", () => {
  it("drops masked account numbers and GSTINs but keeps everything else", () => {
    expect(withoutMaskedFields({ accountNumber: "********9012", gstin: "***********1Z5", bankName: "HDFC" })).toEqual({ bankName: "HDFC" });
  });

  it("keeps an empty GSTIN, which means clear it", () => {
    expect(withoutMaskedFields({ gstin: "" })).toEqual({ gstin: "" });
  });
});

describe("paymentFormFields", () => {
  it("returns trimmed fields without the userId", () => {
    expect(paymentFormFields(formOf({ ...complete, userId: "u1", companyName: "  Studio Co  " }), false)).toEqual({ ...complete, companyName: "Studio Co" });
  });

  it("requires every bank field when creating", () => {
    expect(() => paymentFormFields(formOf({ ...complete, accountNumber: "" }), false)).toThrow("accountNumber");
  });

  it("lets an edit keep the masked account number", () => {
    expect(paymentFormFields(formOf({ ...complete, accountNumber: "********9012" }), true)).not.toHaveProperty("accountNumber");
  });

  it("rejects an edit that blanks a required field", () => {
    expect(() => paymentFormFields(formOf({ ...complete, bankName: "" }), true)).toThrow("bankName");
  });

  it("checks the account number is 9 to 20 digits", () => {
    expect(() => paymentFormFields(formOf({ ...complete, accountNumber: "12AB" }), false)).toThrow("only digits");
    expect(() => paymentFormFields(formOf({ ...complete, accountNumber: "12345" }), false)).toThrow("at least 9");
  });
});
