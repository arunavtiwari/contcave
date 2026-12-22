import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  db: { paymentDetails: { findUnique: vi.fn(), update: vi.fn() } },
  decrypt: vi.fn(),
  upsert: vi.fn(),
  updateVendor: vi.fn(),
  email: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prismadb", () => ({ default: mocks.db }));
vi.mock("@/lib/payment-details", () => ({ decryptPaymentDetailsInternal: mocks.decrypt, upsertPaymentDetailsSafe: mocks.upsert }));
vi.mock("@/lib/cashfree/cashfree", () => ({ CashfreeVendorNotFoundError: class extends Error {}, cfEnsureVendor: vi.fn(), cfUpdateVendor: mocks.updateVendor }));
vi.mock("@/lib/security/encryption", () => ({ encryptionService: {} }));
vi.mock("@/lib/email/templates", () => ({ sendBankDetailsChangedOwner: mocks.email }));

const { savePaymentDetails } = await import("@/lib/payout/savePaymentDetails");

const owner = {
  id: "o1", name: "Host", email: "host@studio.in", phone: "9876500000",
  email_verified: true, phone_verified: true, aadhaar_verified: true, bank_verified: true,
};
const saved = { accountHolderName: "Host", accountNumber: "111122223333", ifscCode: "HDFC0000001", cashfreeVendorId: "v_o1" };

describe("changing the payout bank account", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.db.paymentDetails.findUnique.mockResolvedValue({ id: "p1", gstin: null, pan: "x" });
    mocks.db.paymentDetails.update.mockResolvedValue({});
    mocks.decrypt.mockReturnValue(saved);
    mocks.upsert.mockResolvedValue({ success: true, data: {} });
    mocks.email.mockResolvedValue(undefined);
  });

  it("starts the payout hold and tells the owner", async () => {
    await savePaymentDetails(owner, { accountNumber: "444455556666" });
    expect(mocks.db.paymentDetails.update).toHaveBeenCalledWith({ where: { userId: "o1" }, data: { bankChangedAt: expect.any(Date) } });
    expect(mocks.email).toHaveBeenCalledWith({ toEmail: "host@studio.in", toName: "Host" });
    expect(mocks.updateVendor).toHaveBeenCalled();
  });

  it("does neither when the account stays the same", async () => {
    await savePaymentDetails(owner, { accountNumber: saved.accountNumber, ifscCode: saved.ifscCode });
    expect(mocks.db.paymentDetails.update).not.toHaveBeenCalled();
    expect(mocks.email).not.toHaveBeenCalled();
  });

  it("refuses a change that couldn't reach the payout provider", async () => {
    await expect(savePaymentDetails({ ...owner, phone_verified: false }, { accountNumber: "444455556666" })).rejects.toThrow(/Finish verifying/);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
