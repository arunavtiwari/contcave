import "server-only";

import type { Transaction } from "@prisma/client";

import { type CashfreeRefundState, cfCreateRefund, cfFetchRefund } from "@/lib/cashfree/cashfree";
import { UserFacingError } from "@/lib/errors";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import prisma from "@/lib/prismadb";

import { refundCallOutcome } from "./records";

export const UNBOOKED_REFUND_NOTE = "Refunded: slot was reserved by another booking";

type UnbookedPayment = Pick<Transaction, "id" | "cfOrderId" | "amount">;

const firstRefundId = (transactionId: string) => `rf_auto_${transactionId}`;

/** A refused refund id can't be reused at Cashfree, so the next try gets its own. */
function nextUnbookedRefundId(refundId: string, transactionId: string) {
  const attempt = Number(refundId.slice(firstRefundId(transactionId).length + 1)) || 0;
  return `${firstRefundId(transactionId)}r${attempt + 1}`;
}

async function sendRefund(payment: UnbookedPayment, refundId: string): Promise<CashfreeRefundState> {
  try {
    return await cfCreateRefund({ order_id: payment.cfOrderId!, refund_amount: payment.amount, refund_id: refundId, refund_note: "Conflict resolution" });
  } catch (error) {
    if (refundCallOutcome(error) === "rejected") throw error;
    console.warn("[UnbookedRefund] Refund outcome unknown; checking with Cashfree", { refundId, error });
    return await cfFetchRefund(payment.cfOrderId!, refundId).catch(() => "PENDING" as const);
  }
}

/**
 * Refunds a payment whose slot was taken before it became a booking. The payment is claimed as refunded first, so a
 * repeated webhook can never book it while its money is on the way back; `pendingRefundId` stays until Cashfree
 * confirms the refund. Null when another run claimed it; `confirmed` once the money has gone back.
 */
export async function refundUnbookedPayment(payment: UnbookedPayment): Promise<{ confirmed: boolean } | null> {
  const refundId = firstRefundId(payment.id);
  const claimed = await prisma.transaction.updateMany({
    where: { id: payment.id, status: { in: ["PENDING", "SUCCESS"] }, OR: [{ reservationId: null }, { reservationId: { isSet: false } }] },
    data: { status: "REFUNDED", description: UNBOOKED_REFUND_NOTE, pendingRefundId: refundId },
  });
  if (claimed.count !== 1) return null;
  let state: CashfreeRefundState;
  try {
    state = await sendRefund(payment, refundId);
  } catch (error) {
    await prisma.transaction.update({
      where: { id: payment.id },
      data: { status: "SUCCESS", description: "Slot conflict detected; automatic refund is pending retry", pendingRefundId: null },
    });
    throw error;
  }
  if (state === "SUCCESS") {
    await prisma.transaction.update({ where: { id: payment.id }, data: { pendingRefundId: null } });
    return { confirmed: true };
  }
  if (state === "FAILED") {
    await prisma.transaction.update({ where: { id: payment.id }, data: { pendingRefundId: nextUnbookedRefundId(refundId, payment.id) } });
  }
  return { confirmed: false };
}

async function finishUnbookedRefund(payment: UnbookedPayment & { pendingRefundId: string }) {
  let refundId = payment.pendingRefundId;
  let state = await cfFetchRefund(payment.cfOrderId!, refundId);
  if (state === "MISSING") state = await sendRefund(payment, refundId);
  if (state === "FAILED") {
    refundId = nextUnbookedRefundId(refundId, payment.id);
    await prisma.transaction.update({ where: { id: payment.id }, data: { pendingRefundId: refundId } });
    state = await sendRefund(payment, refundId);
  }
  if (state === "FAILED") throw new UserFacingError("Cashfree refused the refund twice in a row");
  if (state !== "SUCCESS") return false;
  await PaymentVoucherService.ensureReceiptVoucherForTransaction(payment.id);
  await PaymentVoucherService.ensureRefundVoucherForTransaction(payment.id, UNBOOKED_REFUND_NOTE);
  await prisma.transaction.update({ where: { id: payment.id }, data: { pendingRefundId: null } });
  return true;
}

/** The invoice-retry sweep: confirms refunds of payments that never became a booking, sends refused ones again and issues their refund vouchers. */
export async function finishUnbookedRefunds(limit = 50) {
  const payments = await prisma.transaction.findMany({
    where: { status: "REFUNDED", pendingRefundId: { not: null } },
    select: { id: true, cfOrderId: true, amount: true, pendingRefundId: true },
    orderBy: { updatedAt: "asc" },
    take: limit,
  });
  const results: Array<{ id: string; status: "finished" | "skipped" | "failed"; error?: string }> = [];
  for (const { pendingRefundId, ...payment } of payments) {
    if (!pendingRefundId) continue;
    await prisma.transaction.update({ where: { id: payment.id }, data: { updatedAt: new Date() } });
    try {
      results.push({ id: payment.id, status: await finishUnbookedRefund({ ...payment, pendingRefundId }) ? "finished" : "skipped" });
    } catch (error) {
      console.error("[UnbookedRefund] Refund still incomplete", { transactionId: payment.id, error });
      results.push({ id: payment.id, status: "failed", error: error instanceof Error ? error.message : String(error) });
    }
  }
  return results;
}
