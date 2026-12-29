import { describe, expect, it } from "vitest";

import { DAMAGE_RECEIPT_STATEMENT, damageReceiptPdfData, isV2DamagePayment } from "@/lib/invoice/damageReceipt";
import { invoiceableTransactionWhere } from "@/lib/invoice/documentTypes";
import { generateInvoicePDFBlob } from "@/lib/invoice/pdfBlob";

const damage = { purpose: "ADDITIONAL_CHARGE" as const, metadata: { type: "DAMAGE" } };

const receipt = () => damageReceiptPdfData({
  receiptNumber: "DRAB12-2627-001",
  issuedAt: new Date("2026-12-01T10:00:00Z"),
  amount: 4500,
  issuedBy: { name: "QA Studio LLP", gstin: "07AAACB1234C1ZH" },
  receivedFrom: { name: "QA Customer" },
  issuedOnBehalfOf: "QA Studio LLP",
  bookingId: "BKG-QA",
  studioName: "QA Studio",
  bookingDate: new Date("2026-11-30T00:00:00Z"),
  durationLabel: "11:00 AM - 1:00 PM",
  claimDescription: "Broken softbox",
  paymentRef: "cf_123",
});

describe("damage receipt", () => {
  it("is issued only for damage charges on V2 bookings", () => {
    expect(isV2DamagePayment({ invoiceFlow: "V2" }, damage)).toBe(true);
    expect(isV2DamagePayment({ invoiceFlow: "LEGACY" }, damage)).toBe(false);
    expect(isV2DamagePayment(null, damage)).toBe(false);
    expect(isV2DamagePayment({ invoiceFlow: "V2" }, { purpose: "ADDITIONAL_CHARGE", metadata: { type: "SERVICE" } })).toBe(false);
    expect(isV2DamagePayment({ invoiceFlow: "V2" }, { purpose: "EXTENSION", metadata: null })).toBe(false);
  });

  it("charges no GST, has no SAC or place of supply, and says it is compensation, not a supply", () => {
    const data = receipt();
    expect(data.documentType).toBe("DAMAGE_RECEIPT");
    expect(data.gstAmount).toBe(0);
    expect(data.taxBreakup).toBeUndefined();
    expect(data.gst).toBeUndefined();
    expect(data.sac).toBeUndefined();
    expect(data.amount).toBe(4500);
    expect(data.totalAmount).toBe(4500);
    expect(data.lineItems).toEqual([expect.objectContaining({ taxableValue: 4500, subText: "Broken softbox. Payment reference cf_123" })]);
    expect(data.lineItems[0].cgstAmount ?? 0).toBe(0);
    expect(data.notes).toEqual([DAMAGE_RECEIPT_STATEMENT]);
    expect(DAMAGE_RECEIPT_STATEMENT).toMatch(/not consideration for a supply/);
    expect(DAMAGE_RECEIPT_STATEMENT).toMatch(/no GST/);
    expect(DAMAGE_RECEIPT_STATEMENT).toMatch(/Circular 178\/10\/2022/);
    expect(data.issuedOnBehalfOf).toBe("QA Studio LLP");
  });

  it("renders on the shared document layout", { timeout: 30_000 }, async () => {
    const blob = await generateInvoicePDFBlob(receipt());
    expect(blob.size).toBeGreaterThan(0);
  });

  it("keeps V2 damage charges off the tax invoice and monthly owner documents, legacy damage unchanged", () => {
    const chargeArms = invoiceableTransactionWhere.OR.filter((arm) => arm.purpose === "ADDITIONAL_CHARGE");
    expect(chargeArms).toEqual([
      { purpose: "ADDITIONAL_CHARGE", additionalCharge: { is: { status: "PAID", type: "SERVICE" } } },
      {
        purpose: "ADDITIONAL_CHARGE",
        additionalCharge: { is: { status: "PAID", type: "DAMAGE" } },
        reservation: { is: { OR: [{ invoiceFlow: "LEGACY" }, { invoiceFlow: null }, { invoiceFlow: { isSet: false } }] } },
      },
    ]);
  });
});
