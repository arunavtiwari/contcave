import { GST_RATE } from "@/constants/gst";
import { roundMoney, toPaise } from "@/lib/money";
import { CANCELLATION_COMMISSION, isFeeStatus, keptValues, STANDARD_COMMISSION } from "@/lib/payout/commission";

/** Plan 4: a booking that, by `at`, was marked a no-show or cancelled keeping a fee pays 20% of its booking value. */
export function keptFeeBy(booking: { status: string; cancelledAt: Date | null; noShowAt: Date | null }, at: Date) {
  const feeAt = booking.status === "NO_SHOW" ? booking.noShowAt : booking.cancelledAt;
  return isFeeStatus(booking.status) && Boolean(feeAt) && feeAt!.getTime() <= at.getTime();
}

export type CommissionPayment = { id: string; reservationId: string; bookingId: string; amount: number; createdAt: Date };

export type CommissionLineValue = { transactionId: string; reservationId: string; bookingId: string; commission: number };

/** A booking's customer documents issued up to the end of the month being billed. */
export type CommissionDocumentsAsOf = {
  /** Bookings that kept a cancellation or no-show fee by then: 20% of the booking value. */
  feeBookingIds: Set<string>;
  refundVouchers: Array<{ transactionId: string; amount: number }>;
  invoices: Array<{ id: string; transactionIds: string[] }>;
  /** Customer credit notes, with or without money refunded. */
  creditNotes: Array<{ linkedInvoiceId: string; amount: number }>;
};

/**
 * Each payment's commission as at the month end, from the documents issued by then (plan 6, 8): 12% of what the customer
 * kept (paid, less refund vouchers and credit notes), or 20% of the booking value for a booking that kept a fee; nothing
 * once nothing is kept. A credit note spreads over its invoice's payments newest first, as refunds do.
 */
export function commissionTargets(payments: CommissionPayment[], documents: CommissionDocumentsAsOf): CommissionLineValue[] {
  const remaining = new Map(payments.map((payment) => [payment.id, toPaise(payment.amount)]));
  for (const voucher of documents.refundVouchers) {
    if (remaining.has(voucher.transactionId)) remaining.set(voucher.transactionId, remaining.get(voucher.transactionId)! - toPaise(voucher.amount));
  }
  const newestFirst = [...payments].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
  for (const creditNote of documents.creditNotes) {
    const covered = new Set(documents.invoices.find((invoice) => invoice.id === creditNote.linkedInvoiceId)?.transactionIds ?? []);
    let left = toPaise(creditNote.amount);
    for (const payment of newestFirst) {
      if (left <= 0) break;
      if (!covered.has(payment.id)) continue;
      const share = Math.min(left, Math.max(0, remaining.get(payment.id)!));
      remaining.set(payment.id, remaining.get(payment.id)! - share);
      left -= share;
    }
  }

  return payments.map((payment) => {
    const line = { transactionId: payment.id, reservationId: payment.reservationId, bookingId: payment.bookingId };
    const kept = Math.max(0, remaining.get(payment.id)!) / 100;
    if (kept <= 0) return { ...line, commission: 0 };
    const rule = documents.feeBookingIds.has(payment.reservationId) ? CANCELLATION_COMMISSION : STANDARD_COMMISSION;
    const values = keptValues({ amount: payment.amount, refundedAmount: roundMoney(payment.amount - kept) }, rule);
    return { ...line, commission: roundMoney(values.commissionBase * rule.pct) };
  });
}

export type CommissionLedgerDocument = {
  id: string;
  kind: "INVOICE" | "CREDIT_NOTE";
  /** Credit notes: the commission invoice they reduce. */
  linkedInvoiceId: string | null;
  issuedAt: Date;
  lines: Array<{ transactionId: string; commission: number }>;
};

export type CommissionAdjustments = {
  invoiceLines: CommissionLineValue[];
  credits: Array<{ linkedInvoiceId: string; lines: CommissionLineValue[] }>;
};

/**
 * Compares each payment's commission now with what earlier commission invoices billed less earlier commission credit notes.
 * An increase goes on this month's commission invoice; a decrease becomes a commission credit note against the invoices
 * that billed it, newest first and never more than each billed (plan 6, s.34(1)).
 */
export function commissionAdjustments(targets: CommissionLineValue[], ledger: CommissionLedgerDocument[]): CommissionAdjustments {
  const invoices = ledger.filter((document) => document.kind === "INVOICE")
    .sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime() || b.id.localeCompare(a.id));
  const credits = new Map<string, CommissionLineValue[]>();
  const invoiceLines: CommissionLineValue[] = [];

  for (const target of targets) {
    const billedPaise = (document: CommissionLedgerDocument) =>
      document.lines.filter((line) => line.transactionId === target.transactionId).reduce((sum, line) => sum + toPaise(line.commission), 0);
    const netByInvoice = invoices.map((invoice) => ({
      id: invoice.id,
      net: billedPaise(invoice) - ledger
        .filter((document) => document.kind === "CREDIT_NOTE" && document.linkedInvoiceId === invoice.id)
        .reduce((sum, document) => sum + billedPaise(document), 0),
    }));
    const delta = toPaise(target.commission) - netByInvoice.reduce((sum, invoice) => sum + invoice.net, 0);
    if (delta > 0) invoiceLines.push({ ...target, commission: delta / 100 });

    let remaining = -delta;
    for (const invoice of netByInvoice) {
      if (remaining <= 0) break;
      const share = Math.min(remaining, invoice.net);
      if (share <= 0) continue;
      credits.set(invoice.id, [...(credits.get(invoice.id) ?? []), { ...target, commission: share / 100 }]);
      remaining -= share;
    }
  }

  return { invoiceLines, credits: [...credits].map(([linkedInvoiceId, lines]) => ({ linkedInvoiceId, lines })) };
}

/**
 * What a commission credit note still owes the studio through its next payout: the part of each credited line its payout
 * breakdown still deducts (no refund recomputed it, for example a credit note after the payout), plus the GST on it unless
 * the credit note is a financial one.
 */
export function payoutCreditDue(params: {
  lines: CommissionLineValue[];
  targets: Map<string, number>;
  deducted: Map<string, number | null>;
  financial: boolean;
}) {
  const owedPaise = params.lines.reduce((sum, line) => {
    const deducted = params.deducted.get(line.transactionId);
    if (deducted == null) return sum;
    const unreflected = toPaise(deducted) - toPaise(params.targets.get(line.transactionId) ?? 0);
    return sum + Math.max(0, Math.min(toPaise(line.commission), unreflected));
  }, 0);
  const owed = owedPaise / 100;
  return params.financial ? owed : roundMoney(owed + roundMoney(owed * GST_RATE));
}
