import type { Prisma } from "@prisma/client";

import { RENTING_SAC } from "@/constants/gst";
import { metadataObject } from "@/lib/db/json";
import { isV2 } from "@/lib/invoice/flow";
import type { InvoiceParty, InvoicePDFData, InvoiceTaxBreakup } from "@/lib/invoice/pdfBlob";
import { transactionPayoutBreakdown } from "@/lib/payout/breakdown";

type PaidOutTransaction = {
  payoutSplitAt: Date | null;
  metadata: Prisma.JsonValue | null;
  reservation: Parameters<typeof isV2>[0];
};

export type ReverseChargePayout = { paidAt: Date; share: number; reference: string | null };

/** The studio's share, before deductions, in a payout made to a studio without GST on a V2 booking; null for any other payment. */
export function reverseChargePayoutOf(txn: PaidOutTransaction): ReverseChargePayout | null {
  const breakdown = transactionPayoutBreakdown(txn.metadata);
  if (!txn.payoutSplitAt || !isV2(txn.reservation) || breakdown?.model !== "B_PRINCIPAL" || !breakdown.studioAmount) return null;
  const { reference } = metadataObject(metadataObject(txn.metadata).manualPayout);
  return { paidAt: txn.payoutSplitAt, share: breakdown.studioAmount, reference: typeof reference === "string" ? reference : null };
}

type PayoutVoucher = {
  voucherNumber: string;
  payout: ReverseChargePayout;
  supplier: InvoiceParty;
  contcave: InvoiceParty;
  gst: NonNullable<InvoicePDFData["gst"]>;
  tax: InvoiceTaxBreakup;
  bookingId: string | null;
  studioName: string;
  bookingDate: Date;
  durationLabel: string;
};

/** The payment voucher on the shared document layout (Rule 52). */
export function payoutVoucherPdfData({ payout, tax, ...voucher }: PayoutVoucher): InvoicePDFData {
  return {
    documentType: "PAYMENT_VOUCHER",
    invoiceNumber: voucher.voucherNumber,
    invoiceDate: payout.paidAt,
    paymentMode: "Paid by ContCave",
    bookingId: voucher.bookingId,
    studioName: voucher.studioName,
    bookingDate: voucher.bookingDate,
    durationLabel: voucher.durationLabel,
    billedBy: voucher.supplier,
    billedTo: voucher.contcave,
    lineItems: [{
      description: "Studio share",
      subText: payout.reference ? `Payment reference ${payout.reference}` : null,
      sac: RENTING_SAC.code,
      quantity: "1",
      rate: tax.taxableValue,
      taxableValue: tax.taxableValue,
      cgstRate: tax.cgstRate,
      cgstAmount: tax.cgstAmount,
      sgstRate: tax.sgstRate,
      sgstAmount: tax.sgstAmount,
      igstRate: tax.igstRate,
      igstAmount: tax.igstAmount,
    }],
    amount: payout.share,
    gstAmount: tax.totalTax,
    taxBreakup: tax,
    totalAmount: payout.share,
    sac: RENTING_SAC,
    gst: voucher.gst,
    notes: [
      "This payment voucher records your share of this booking before any deductions shown on your payout statement.",
      "The GST is payable by Arkanet Ventures LLP under reverse charge. It is not deducted from your payout.",
    ],
  };
}

