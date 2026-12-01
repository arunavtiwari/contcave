import "server-only";

import type { Invoice, PaymentVoucher } from "@prisma/client";

import { cfCreateRefund } from "@/lib/cashfree/cashfree";
import { UserFacingError } from "@/lib/errors";
import { InvoiceService } from "@/lib/invoice/service";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { isDamageCharge } from "@/lib/payout/fyGross";
import prisma from "@/lib/prismadb";

import { allocateRefund, type RefundablePayment } from "./allocate";

const PAYOUT_SENT_MESSAGE = "The studio has already been paid for this booking, so it can't be refunded here. Contact ContCave support.";

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

const refundablePaymentSelect = { id: true, createdAt: true, amount: true, refundedAmount: true, cfOrderId: true, purpose: true, metadata: true } as const;

async function bookingPayments(reservationId: string) {
  const [payments, splitPayment] = await Promise.all([
    prisma.transaction.findMany({ where: { reservationId, status: "SUCCESS" }, select: refundablePaymentSelect }),
    prisma.transaction.findFirst({ where: { reservationId, payoutSplitAt: { not: null } }, select: { id: true } }),
  ]);
  if (splitPayment) throw new UserFacingError(PAYOUT_SENT_MESSAGE, 409);
  return payments
    .filter((payment) => !isDamageCharge(payment))
    .map((payment) => ({ ...payment, refundable: round2(payment.amount - (payment.refundedAmount ?? 0)) }));
}

/** A booking's paid payments with what each still has to refund (damage compensation excluded), or an error once the studio is paid. */
export async function refundablePayments(reservationId: string): Promise<Array<RefundablePayment & { amount: number }>> {
  return (await bookingPayments(reservationId)).filter((payment) => payment.refundable > 0);
}

/** Claims the refund on the payment before Cashfree is asked, so two refunds can never take the same money. */
async function claimRefund(payment: { id: string; amount: number; refundedAmount: number | null }, amount: number) {
  const refundedAmount = round2((payment.refundedAmount ?? 0) + amount);
  const claimed = await prisma.transaction.updateMany({
    where: {
      id: payment.id,
      status: "SUCCESS",
      ...(payment.refundedAmount == null ? { OR: [{ refundedAmount: null }, { refundedAmount: { isSet: false } }] } : { refundedAmount: payment.refundedAmount }),
    },
    data: { refundedAmount, ...(refundedAmount >= payment.amount ? { status: "REFUNDED", payoutDueAt: null } : {}) },
  });
  if (claimed.count !== 1) throw new UserFacingError("This booking changed while the refund was being made. Refresh and try again.", 409);
  return async () => {
    await prisma.transaction.update({ where: { id: payment.id }, data: { refundedAmount: payment.refundedAmount, status: "SUCCESS" } });
  };
}

export type RefundResult = { refunded: number; vouchers: Array<{ voucher: PaymentVoucher; attachment?: { filename: string; content: string } }>; creditNotes: Invoice[] };

export class RefundService {
  /**
   * Refunds part or all of a booking through Cashfree, newest payment first (plan section 6). Each refund is
   * documented once: a refund voucher naming the receipt it reverses before the payment is invoiced, otherwise a
   * credit note against the invoice (plan section 3). Refunds stop once the studio's payout split was sent.
   */
  static async refund(params: { reservationId: string; amount: number | "ALL"; note: string; refundIdPrefix: string }): Promise<RefundResult> {
    const payments = await bookingPayments(params.reservationId);
    const available = payments.filter((payment) => payment.refundable > 0);
    const amount = params.amount === "ALL" ? round2(available.reduce((sum, payment) => sum + payment.refundable, 0)) : round2(params.amount);
    const result: RefundResult = { refunded: 0, vouchers: [], creditNotes: [] };
    if (amount <= 0) return result;
    const refundable = round2(available.reduce((sum, payment) => sum + payment.refundable, 0));
    if (amount > refundable) throw new UserFacingError(`Only ${refundable.toFixed(2)} is left to refund on this booking.`);

    const allocations = allocateRefund(amount, available);
    const creditByInvoice = new Map<string, { transactionId: string; amount: number }>();
    for (const allocation of allocations) {
      const payment = payments.find((candidate) => candidate.id === allocation.id)!;
      if (!payment.cfOrderId) throw new UserFacingError("This booking wasn't paid through ContCave checkout, so it can't be refunded here.", 409);
      const refundId = `${params.refundIdPrefix}_${payment.id}`;
      const undo = await claimRefund(payment, allocation.amount);
      try {
        await cfCreateRefund({ order_id: payment.cfOrderId, refund_amount: allocation.amount, refund_id: refundId, refund_note: params.note });
      } catch (error) {
        if (!/already|duplicate|exist/i.test(error instanceof Error ? error.message : String(error))) {
          await undo();
          throw error;
        }
        console.warn("[RefundService] Treating existing Cashfree refund as success", { refundId });
      }
      await prisma.transaction.update({ where: { id: payment.id }, data: { description: params.note } });
      result.refunded = round2(result.refunded + allocation.amount);

      const invoice = await InvoiceService.findCustomerInvoiceCovering(payment.id);
      if (invoice) {
        const credit = creditByInvoice.get(invoice.id);
        creditByInvoice.set(invoice.id, { transactionId: credit?.transactionId ?? payment.id, amount: round2((credit?.amount ?? 0) + allocation.amount) });
        continue;
      }
      await PaymentVoucherService.ensureRefundVoucherForTransaction(payment.id, params.note, { refundId, amount: allocation.amount })
        .then((voucher) => result.vouchers.push(voucher))
        .catch((error) => console.error("[RefundService] Refund voucher failed", { refundId, error }));
    }

    for (const [invoiceId, credit] of creditByInvoice) {
      await InvoiceService.issueCreditNote({ invoiceId, ...credit, reason: params.note, refundKey: params.refundIdPrefix })
        .then((creditNote) => result.creditNotes.push(creditNote))
        .catch((error) => console.error("[RefundService] Credit note failed", { invoiceId, error }));
    }

    const booking = await prisma.reservation.findUniqueOrThrow({ where: { id: params.reservationId }, select: { refundAmount: true } });
    await prisma.reservation.update({
      where: { id: params.reservationId },
      data: { refundAmount: round2((booking.refundAmount ?? 0) + result.refunded), refundRecordedAt: new Date(), refundNote: params.note.slice(0, 500) },
    });
    return result;
  }
}
