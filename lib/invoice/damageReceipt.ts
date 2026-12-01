import type { InvoiceFlow, TransactionPurpose } from "@prisma/client";

import { isDamageCharge } from "@/lib/payout/fyGross";

import { isV2 } from "./flow";
import type { InvoiceParty, InvoicePDFData } from "./pdfBlob";

export const DAMAGE_RECEIPT_STATEMENT =
  "This amount is compensation for actual loss or damage to the studio's property, at the cost shown on the bill or quote the studio submitted and ContCave approved. It is not consideration for a supply, so no GST is charged (CBIC Circular 178/10/2022-GST, paras 7.1.4 to 7.1.6). The full amount is passed to the studio.";

/** A damage charge on a V2 booking gets a damage receipt, never a receipt voucher or a tax invoice. */
export function isV2DamagePayment(
  reservation: { invoiceFlow?: InvoiceFlow | null } | null | undefined,
  txn: { purpose: TransactionPurpose; metadata: unknown },
) {
  return isV2(reservation) && isDamageCharge(txn);
}

type DamageReceipt = {
  receiptNumber: string;
  issuedAt: Date;
  amount: number;
  issuedBy: InvoiceParty;
  receivedFrom: InvoiceParty;
  issuedOnBehalfOf: string | null;
  bookingId: string | null;
  studioName: string;
  bookingDate: Date;
  durationLabel: string;
  claimDescription: string | null;
  paymentRef: string | null;
};

/** The damage receipt on the shared document layout: one compensation line, no SAC, no GST and no place of supply. */
export function damageReceiptPdfData(receipt: DamageReceipt): InvoicePDFData {
  const subText = [receipt.claimDescription, receipt.paymentRef ? `Payment reference ${receipt.paymentRef}` : null].filter(Boolean).join(". ");
  return {
    documentType: "DAMAGE_RECEIPT",
    invoiceNumber: receipt.receiptNumber,
    invoiceDate: receipt.issuedAt,
    paymentMode: "Collected via ContCave",
    bookingId: receipt.bookingId,
    studioName: receipt.studioName,
    bookingDate: receipt.bookingDate,
    durationLabel: receipt.durationLabel,
    billedBy: receipt.issuedBy,
    billedTo: receipt.receivedFrom,
    lineItems: [{
      description: "Compensation for damage to studio property",
      subText: subText || null,
      quantity: "1",
      rate: receipt.amount,
      taxableValue: receipt.amount,
    }],
    amount: receipt.amount,
    gstAmount: 0,
    totalAmount: receipt.amount,
    notes: [DAMAGE_RECEIPT_STATEMENT],
    issuedOnBehalfOf: receipt.issuedOnBehalfOf,
  };
}
