import { describe, expect, it } from "vitest";

import { type CommissionDocumentsAsOf, commissionTargets, keptFeeBy, ledgerAdjustments, type LedgerDocument, payoutCreditDue, studioShareTargets } from "@/lib/invoice/monthlyOwnerLedger";

const base = { id: "p1", reservationId: "r1", bookingId: "BKG-1", amount: 2832, createdAt: new Date("2026-10-01T06:30:00.000Z") };
const extra = { id: "p2", reservationId: "r1", bookingId: "BKG-1", amount: 708, createdAt: new Date("2026-10-01T08:30:00.000Z") };
const noDocuments: CommissionDocumentsAsOf = { feeBookingIds: new Set<string>(), refundVouchers: [], invoices: [{ id: "i1", transactionIds: ["p1", "p2"] }], creditNotes: [] };
const commissionOf = (documents: Partial<CommissionDocumentsAsOf>) =>
  commissionTargets([base, extra], { ...noDocuments, ...documents }).map((line) => line.amount);

const target = (transactionId: string, amount: number) => ({ transactionId, reservationId: "r1", bookingId: "BKG-1", amount });

const invoice = (id: string, issuedAt: string, lines: Array<[string, number]>): LedgerDocument => ({
  id, kind: "INVOICE", linkedInvoiceId: null, issuedAt: new Date(issuedAt), lines: lines.map(([transactionId, amount]) => ({ transactionId, amount })),
});
const credit = (id: string, linkedInvoiceId: string, lines: Array<[string, number]>): LedgerDocument => ({
  id, kind: "CREDIT_NOTE", linkedInvoiceId, issuedAt: new Date("2026-12-31T18:29:59.999Z"), lines: lines.map(([transactionId, amount]) => ({ transactionId, amount })),
});

describe("commission per payment as at the month end", () => {
  it("is 12% of the booking value kept, or 20% of the whole booking value once a fee was kept", () => {
    expect(commissionOf({})).toEqual([288, 72]);
    expect(commissionOf({ feeBookingIds: new Set(["r1"]), refundVouchers: [{ transactionId: "p1", amount: 1416 }] })).toEqual([480, 120]);
  });

  it("goes down with refund vouchers and credit notes issued by then, credit notes newest payment first, with or without a refund", () => {
    expect(commissionOf({ refundVouchers: [{ transactionId: "p1", amount: 1416 }] })).toEqual([144, 72]);
    expect(commissionOf({ creditNotes: [{ linkedInvoiceId: "i1", amount: 900 }] })).toEqual([268.47, 0]);
    expect(commissionOf({ creditNotes: [{ linkedInvoiceId: "other", amount: 900 }] })).toEqual([288, 72]);
  });

  it("is nothing once nothing is kept, even for a booking that kept a fee", () => {
    expect(commissionOf({ feeBookingIds: new Set(["r1"]), refundVouchers: [{ transactionId: "p1", amount: 2832 }, { transactionId: "p2", amount: 708 }] })).toEqual([0, 0]);
  });

  it("counts a fee only once the no-show or fee-keeping cancellation happened by the month end", () => {
    const monthEnd = new Date("2026-10-31T18:29:59.999Z");
    expect(keptFeeBy({ status: "NO_SHOW", noShowAt: new Date("2026-10-20T00:00:00.000Z"), cancelledAt: null }, monthEnd)).toBe(true);
    expect(keptFeeBy({ status: "PARTIALLY_REFUNDED", cancelledAt: new Date("2026-11-02T00:00:00.000Z"), noShowAt: null }, monthEnd)).toBe(false);
    expect(keptFeeBy({ status: "COMPLETED", cancelledAt: null, noShowAt: null }, monthEnd)).toBe(false);
  });
});

describe("studio share per payment as at the month end", () => {
  const shareOf = (feeBookingIds: string[], refunds: Array<{ transactionId: string; amount: number }>) =>
    studioShareTargets([base], { feeBookingIds: new Set(feeBookingIds), refunds }).map((line) => line.amount);

  it("is the booking value kept less the commission: 88%, 80% on a no-show and 30% after a half refund with a fee", () => {
    expect(shareOf([], [])).toEqual([2112]);
    expect(shareOf(["r1"], [])).toEqual([1920]);
    expect(shareOf(["r1"], [{ transactionId: "p1", amount: 1416 }])).toEqual([720]);
  });

  it("is nothing once everything is refunded or only ContCave's cancellation fee is kept", () => {
    expect(shareOf([], [{ transactionId: "p1", amount: 2832 }])).toEqual([0]);
    expect(shareOf(["r1"], [{ transactionId: "p1", amount: 2766.86 }])).toEqual([0]);
  });
});

describe("payout credit owed with a commission credit note", () => {
  const lines = [target("p1", 144)];
  it("owes the commission and its GST the payout still deducts, and nothing a refund already took off the payout", () => {
    expect(payoutCreditDue({ lines, targets: new Map([["p1", 144]]), deducted: new Map([["p1", 288]]), financial: false })).toBe(169.92);
    expect(payoutCreditDue({ lines, targets: new Map([["p1", 144]]), deducted: new Map([["p1", 144]]), financial: false })).toBe(0);
    expect(payoutCreditDue({ lines, targets: new Map([["p1", 144]]), deducted: new Map([["p1", 288]]), financial: true })).toBe(144);
  });
});

describe("commission invoice and credit-note lines", () => {
  it("bills new payments in full and nothing again for payments already billed", () => {
    const result = ledgerAdjustments([target("p1", 288), target("p2", 480)], [invoice("i1", "2026-10-31T18:29:59.999Z", [["p1", 288]])]);
    expect(result).toEqual({ invoiceLines: [target("p2", 480)], credits: [] });
  });

  it("bills only an increase, such as a later supplementary charge on the same payment", () => {
    expect(ledgerAdjustments([target("p1", 300.5)], [invoice("i1", "2026-10-31T18:29:59.999Z", [["p1", 288]])]).invoiceLines).toEqual([target("p1", 12.5)]);
  });

  it("credits a decrease against the invoice that billed it, net of earlier credit notes", () => {
    const ledger = [invoice("i1", "2026-10-31T18:29:59.999Z", [["p1", 288]]), credit("c1", "i1", [["p1", 100]])];
    expect(ledgerAdjustments([target("p1", 188)], ledger)).toEqual({ invoiceLines: [], credits: [] });
    expect(ledgerAdjustments([target("p1", 144)], ledger)).toEqual({ invoiceLines: [], credits: [{ linkedInvoiceId: "i1", lines: [target("p1", 44)] }] });
  });

  it("spreads a decrease newest invoice first and never credits more than an invoice billed", () => {
    const ledger = [invoice("i1", "2026-10-31T18:29:59.999Z", [["p1", 200]]), invoice("i2", "2026-11-30T18:29:59.999Z", [["p1", 88]])];
    expect(ledgerAdjustments([target("p1", 0)], ledger).credits).toEqual([
      { linkedInvoiceId: "i2", lines: [target("p1", 88)] },
      { linkedInvoiceId: "i1", lines: [target("p1", 200)] },
    ]);
  });

  it("works to the paisa", () => {
    expect(ledgerAdjustments([target("p1", 0.3)], [invoice("i1", "2026-10-31T18:29:59.999Z", [["p1", 0.1], ["p1", 0.2]])])).toEqual({ invoiceLines: [], credits: [] });
  });
});
