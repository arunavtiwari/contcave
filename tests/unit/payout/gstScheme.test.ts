import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  db: { paymentDetails: { findUnique: vi.fn(), update: vi.fn() } },
  decrypt: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prismadb", () => ({ default: mocks.db }));
vi.mock("@/lib/payment-details", () => ({ decryptPaymentDetailsInternal: mocks.decrypt, upsertPaymentDetailsSafe: mocks.upsert }));
vi.mock("@/lib/cashfree/cashfree", () => ({ CashfreeVendorNotFoundError: class extends Error {}, cfEnsureVendor: vi.fn(), cfUpdateVendor: vi.fn() }));
vi.mock("@/lib/security/encryption", () => ({ encryptionService: {} }));
vi.mock("@/lib/email/templates", () => ({ sendBankDetailsChangedOwner: vi.fn() }));

const { gstinCheckCharacter } = await import("@/lib/invoice/gstin");
const { savePaymentDetails } = await import("@/lib/payout/savePaymentDetails");
const { unifiedVerificationSchema } = await import("@/schemas/verification");

const gstinOf = (first14: string) => first14 + gstinCheckCharacter(first14);
const LISTED = gstinOf("29ABCDE1234F1Z");
const NEW = gstinOf("07ABCDE1234F1Z");
const owner = { id: "o1", name: "Host", email: "host@studio.in", phone: "9876500000", email_verified: false, phone_verified: false, aadhaar_verified: false, bank_verified: false };

describe("the composition scheme question on payment details", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.db.paymentDetails.findUnique.mockResolvedValue({ id: "p1", gstin: "encrypted", gstScheme: null });
    mocks.decrypt.mockReturnValue({ accountNumber: "111122223333", ifscCode: "HDFC0000001", gstin: LISTED });
    mocks.upsert.mockResolvedValue({ success: true, data: {} });
  });

  it("refuses a new GSTIN under the composition scheme, or without an answer", async () => {
    await expect(savePaymentDetails(owner, { gstin: NEW, gstScheme: "COMPOSITION" })).rejects.toThrow(/can't accept studios under the GST composition scheme/);
    await expect(savePaymentDetails(owner, { gstin: NEW })).rejects.toThrow(/Tell us if this GSTIN/);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("saves a new regular GSTIN with the answer", async () => {
    await savePaymentDetails(owner, { gstin: NEW, gstScheme: "REGULAR" });
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({ gstin: NEW, gstScheme: "REGULAR" }));
  });

  it("never asks a listed studio that keeps its GSTIN", async () => {
    await savePaymentDetails(owner, { gstin: LISTED, bankName: "HDFC" });
    await savePaymentDetails(owner, { gstin: "29ABC****F1Z5", bankName: "HDFC" });
    expect(mocks.upsert).toHaveBeenCalledTimes(2);
  });
});

describe("the composition scheme question in host verification", () => {
  const form = {
    email: "host@studio.in", phone: "9876500000", accountHolderName: "Host Name", accountNumber: "111122223333", bankName: "HDFC", ifscCode: "HDFC0000001",
    gstNumber: NEW, companyName: "Host Studios", companyAddress: "1 Studio Road, Delhi",
  };
  const issues = (extra: object) => unifiedVerificationSchema.safeParse({ ...form, ...extra }).error?.issues.map((issue) => issue.path[0]) ?? [];

  it("needs a No with a GSTIN and nothing without one", () => {
    expect(issues({})).toEqual(["gstScheme"]);
    expect(issues({ gstScheme: "COMPOSITION" })).toEqual(["gstScheme"]);
    expect(issues({ gstScheme: "REGULAR" })).toEqual([]);
    expect(issues({ gstNumber: "", companyName: "", companyAddress: "" })).toEqual([]);
  });
});
