import "server-only";

import type { Prisma } from "@prisma/client";

import { cfTerminateOrder } from "@/lib/cashfree/cashfree";
import { deliverableEmail } from "@/lib/email/placeholder";
import { sendUnappliedPaymentRefundCustomer } from "@/lib/email/templates";
import { isV2DamagePayment } from "@/lib/invoice/damageReceipt";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import prisma from "@/lib/prismadb";
import { refundsRefusedWhere } from "@/lib/refund/records";
import { RefundService } from "@/lib/refund/service";
import { formatReservationDate } from "@/lib/reservation/time";

const UNAPPLIED_REFUND_KEY = "rf_unapplied";
const REFUND_NOTE = "Refunded: the request was closed before the payment arrived";

/** The extension or charge a payment was for. */
type PaidRequest = { extensionId: string } | { chargeId: string };

const requestLabel = (request: PaidRequest) => ("extensionId" in request ? "extension" : "charge");

/** Stops a closed extension or charge from being paid. Best effort: a payment that still gets through is refunded. */
export async function closePaymentOrders(where: Pick<Prisma.TransactionWhereInput, "extensionRequestId" | "additionalChargeId">) {
  const payments = await prisma.transaction.findMany({ where: { ...where, status: { in: ["CANCELLED", "FAILED"] } }, select: { cfOrderId: true } });
  await Promise.all(payments.map(({ cfOrderId }) => (cfOrderId ? cfTerminateOrder(cfOrderId) : undefined)));
}

const paymentInclude = {
  user: { select: { name: true, email: true } },
  reservation: { select: { id: true, invoiceFlow: true, startDate: true, startTime: true, endTime: true, listing: { select: { title: true } } } },
} satisfies Prisma.TransactionInclude;

/**
 * Sends the money back, receipt first so the refund voucher can name it. Repeating it never refunds twice; a refund that
 * fails here is tried again by the invoice-retry sweep (`refundUnappliedPayments`). A V2 damage payment has no receipt
 * or voucher: it was never taken as compensation, and no GST was charged on it.
 */
async function refundPayment(txnId: string) {
  const payment = await prisma.transaction.findUnique({ where: { id: txnId }, include: paymentInclude });
  if (!payment?.reservation || payment.status !== "SUCCESS") return;
  if (!isV2DamagePayment(payment.reservation, payment)) {
    await PaymentVoucherService.sendReceiptForTransaction(txnId).catch((error) => {
      console.error("[UnappliedPayment] Receipt failed; refunding without it", { txnId, error });
    });
  }
  const refund = await RefundService.refund({
    reservationId: payment.reservation.id,
    amount: "ALL",
    note: REFUND_NOTE,
    refundKey: UNAPPLIED_REFUND_KEY,
    transactionIds: [txnId],
  });
  await Promise.all(refund.vouchers.map(({ voucher }) => PaymentVoucherService.retryVoucherEmail(voucher.id)));
}

async function tellCustomer(txnId: string, label: string) {
  const payment = await prisma.transaction.findUniqueOrThrow({ where: { id: txnId }, include: paymentInclude });
  const email = deliverableEmail(payment.user.email);
  if (!email || !payment.reservation) return;
  await sendUnappliedPaymentRefundCustomer({
    toEmail: email,
    toName: payment.user.name,
    label,
    studioName: payment.reservation.listing.title,
    startDate: formatReservationDate(payment.reservation.startDate),
    startTime: payment.reservation.startTime,
    endTime: payment.reservation.endTime,
    amount: payment.amount,
  });
}

/** Records a payment its extension or charge can no longer use, refunds it in full and tells the customer once. */
export async function returnUnappliedPayment(params: { request: PaidRequest; reservationId: string; txnId: string; cfPaymentId?: string; reason: string }) {
  const { request, reservationId, txnId, cfPaymentId, reason } = params;
  const label = requestLabel(request);
  const recorded = await prisma.$transaction(async (tx) => {
    const data = { status: "PAYMENT_REVIEW_REQUIRED" as const, cfPaymentId, paidAt: new Date(), failureReason: reason };
    const update = "extensionId" in request
      ? await tx.extensionRequest.updateMany({ where: { id: request.extensionId, status: { notIn: ["PAID", "PAYMENT_REVIEW_REQUIRED"] } }, data })
      : await tx.additionalCharge.updateMany({ where: { id: request.chargeId, status: { notIn: ["PAID", "PAYMENT_REVIEW_REQUIRED"] } }, data });
    if (update.count !== 1) return false;
    const payment = await tx.transaction.update({ where: { id: txnId }, data: { status: "SUCCESS", cfPaymentId, payoutDueAt: null } });
    await tx.reservationChatMessage.create({
      data: { reservationId, kind: "SYSTEM", text: `The ${label} was already closed when the payment arrived, so Rs. ${payment.amount} is being refunded in full.` },
    });
    return true;
  });
  if (!recorded) return;
  await refundPayment(txnId).catch((error) => {
    console.error("[UnappliedPayment] Refund incomplete; the invoice-retry sweep finishes it", { txnId, error });
  });
  await tellCustomer(txnId, label).catch((error) => {
    console.error("[UnappliedPayment] Refund notice failed", { txnId, error });
  });
}

/** The invoice-retry sweep: refunds payments of closed requests that are still held. Ones the bank refused wait for staff in the Failures list. */
export async function refundUnappliedPayments(limit = 50) {
  const held = await prisma.transaction.findMany({
    where: {
      status: "SUCCESS",
      OR: [
        { extensionRequest: { is: { status: "PAYMENT_REVIEW_REQUIRED" } } },
        { additionalCharge: { is: { status: "PAYMENT_REVIEW_REQUIRED" } } },
      ],
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  const refused = await prisma.paymentRefund.findMany({ where: { transactionId: { in: held.map(({ id }) => id) }, ...refundsRefusedWhere }, select: { transactionId: true } });
  const waitingForStaff = new Set(refused.map(({ transactionId }) => transactionId));
  const results: Array<{ id: string; status: "refunded" | "failed"; error?: string }> = [];
  for (const { id } of held.filter((payment) => !waitingForStaff.has(payment.id))) {
    try {
      await refundPayment(id);
      results.push({ id, status: "refunded" });
    } catch (error) {
      console.error("[UnappliedPayment] Refund still incomplete", { transactionId: id, error });
      results.push({ id, status: "failed", error: error instanceof Error ? error.message : String(error) });
    }
  }
  return results;
}
