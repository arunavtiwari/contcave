import "server-only";

import type { Invoice, PaymentRefund, PaymentVoucher, Prisma } from "@prisma/client";

import { type CashfreeRefundState, cfCreateRefund, cfFetchRefund } from "@/lib/cashfree/cashfree";
import { UserFacingError } from "@/lib/errors";
import { isV2DamagePayment } from "@/lib/invoice/damageReceipt";
import { InvoiceService } from "@/lib/invoice/service";
import { roundMoney as round2 } from "@/lib/money";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { isDamageCharge } from "@/lib/payout/fyGross";
import { payoutNotClaimedWhere } from "@/lib/payout/service";
import { refreshPayoutAfterRefund, restorePayoutAfterRefusedRefund } from "@/lib/payout/transactionPayout";
import prisma from "@/lib/prismadb";
import { withTransientRetry } from "@/lib/transient-retry";

import { allocateRefund, type RefundablePayment } from "./allocate";
import {
  type CreditNoteBatch,
  creditNoteBatches,
  MISSING_REFUND_GRACE_MS,
  nextRefundAttempt,
  refundCallOutcome,
  refundIdFor,
  refundsMissingDocumentsWhere,
  refundsRefusedWhere,
} from "./records";

const PAYOUT_SENT_MESSAGE = "The studio has already been paid for this booking, so it can't be refunded here. Contact ContCave support.";
const CHANGED_MESSAGE = "This booking changed while the refund was being made. Refresh and try again.";
const UNCONFIRMED_MESSAGE = "A refund on this booking was sent to the bank but isn't confirmed yet. It is checked again automatically; try again in a few minutes.";
const REFUSED_MESSAGE = "The bank refused this refund, so no money was returned. Try again, or contact ContCave support.";
const MANUAL_REFUND_NEEDED_MESSAGE = "This booking was paid offline. Record how the money was returned to the customer to refund it.";

const refundablePaymentSelect = { id: true, createdAt: true, amount: true, refundedAmount: true, cfOrderId: true, purpose: true, metadata: true } as const;

/** Payments named one by one are checked on their own: they can be damage charges, and payouts of the booking's other payments don't hold them up. */
async function bookingPayments(reservationId: string, transactionIds?: string[]) {
  const named = transactionIds ? { id: { in: transactionIds } } : {};
  const [payments, paidOut] = await Promise.all([
    prisma.transaction.findMany({ where: { reservationId, status: "SUCCESS", ...named }, select: refundablePaymentSelect }),
    prisma.transaction.findFirst({ where: { reservationId, ...named, OR: [{ payoutSplitAt: { not: null } }, { payoutClaimedAt: { not: null } }] }, select: { id: true } }),
  ]);
  if (paidOut) throw new UserFacingError(PAYOUT_SENT_MESSAGE, 409);
  return payments
    .filter((payment) => transactionIds || !isDamageCharge(payment))
    .map((payment) => ({ ...payment, refundable: round2(payment.amount - (payment.refundedAmount ?? 0)) }));
}

type BookingPayment = Awaited<ReturnType<typeof bookingPayments>>[number];

/** A booking's paid payments with what each still has to refund (damage compensation excluded), or an error once the studio is paid. */
export async function refundablePayments(reservationId: string): Promise<Array<RefundablePayment & { amount: number; manual: boolean }>> {
  return (await bookingPayments(reservationId))
    .filter((payment) => payment.refundable > 0)
    .map((payment) => ({ ...payment, manual: !payment.cfOrderId }));
}

/** How the money of an offline (manual-payout) payment was returned, recorded by the admin instead of a Cashfree refund. */
export type ManualRefund = { mode: string; reference?: string | null; recordedById: string };

type RefundRecordInput = { refundKey: string; reservationId: string; note: string; manual?: ManualRefund; emailSkipped: boolean };

/**
 * Claims the refund on the payment and records it in one DB transaction, before Cashfree is asked: two refunds can never
 * take the same money, and a payment whose payout is claimed or sent can't be refunded (M1). A full refund marks the
 * payment REFUNDED, which also keeps it out of automatic payouts; its payout due date is only cleared once the refund
 * succeeds (`settleRefund`), so undoing the claim leaves the payout as it was (C1).
 */
async function claimRefund(payment: BookingPayment, amount: number, input: RefundRecordInput): Promise<PaymentRefund> {
  const refundedAmount = round2((payment.refundedAmount ?? 0) + amount);
  const refundedBefore: Prisma.TransactionWhereInput = payment.refundedAmount == null
    ? { OR: [{ refundedAmount: null }, { refundedAmount: { isSet: false } }] }
    : { refundedAmount: payment.refundedAmount };
  const record = {
    refundKey: input.refundKey,
    transactionId: payment.id,
    reservationId: input.reservationId,
    amount,
    note: input.note.slice(0, 500),
    method: input.manual ? "MANUAL" as const : "CASHFREE" as const,
    status: "PENDING" as const,
    manualMode: input.manual?.mode.trim() || null,
    manualReference: input.manual?.reference?.trim() || null,
    recordedById: input.manual?.recordedById ?? null,
    emailSkipped: input.emailSkipped,
  };
  return await withTransientRetry(() => prisma.$transaction(async (tx) => {
    const claimed = await tx.transaction.updateMany({
      where: { id: payment.id, status: "SUCCESS", AND: [payoutNotClaimedWhere, refundedBefore] },
      data: { refundedAmount, ...(refundedAmount >= payment.amount ? { status: "REFUNDED" } : {}) },
    });
    if (claimed.count !== 1) throw new UserFacingError(CHANGED_MESSAGE, 409);
    const earlier = await tx.paymentRefund.findMany({ where: { refundKey: input.refundKey, transactionId: payment.id }, select: { status: true, attempt: true } });
    if (earlier.some((refund) => refund.status !== "FAILED")) throw new UserFacingError(UNCONFIRMED_MESSAGE, 409);
    const attempt = nextRefundAttempt(earlier);
    return await tx.paymentRefund.create({ data: { ...record, attempt, refundId: refundIdFor(input.refundKey, payment.id, attempt) } });
  }));
}

/** Moves a pending refund to its outcome; false when another run already settled or released it, so only one run records it. */
async function finishRefund(refund: PaymentRefund, outcome: { status: "SUCCEEDED" | "FAILED"; refusedAt?: Date }, payment: (tx: Prisma.TransactionClient) => Promise<void>) {
  return await withTransientRetry(() => prisma.$transaction(async (tx) => {
    const moved = await tx.paymentRefund.updateMany({ where: { id: refund.id, status: "PENDING" }, data: outcome });
    if (moved.count !== 1) return false;
    await payment(tx);
    return true;
  }));
}

/**
 * The refund went through: the record is final, a payment refunded in full has nothing left to pay out (C1), and a
 * partly refunded one has its payout recomputed in the same DB transaction, whichever run settles it.
 */
const settleRefund = (refund: PaymentRefund) => finishRefund(refund, { status: "SUCCEEDED" }, async (tx) => {
  const payment = await tx.transaction.findUniqueOrThrow({ where: { id: refund.transactionId }, select: { amount: true, refundedAmount: true } });
  const fullyRefunded = (payment.refundedAmount ?? 0) + 0.005 >= payment.amount;
  await tx.transaction.update({ where: { id: refund.transactionId }, data: { description: refund.note, ...(fullyRefunded ? { payoutDueAt: null } : {}) } });
  if (!fullyRefunded) await refreshPayoutAfterRefund(tx, refund.transactionId);
});

/**
 * The refund definitely didn't happen: the claimed amount goes back to the payment, whose status and payout are as before
 * the claim. `refusedAt` marks one refused after the request that made it had ended, so staff are told; the booking may
 * have ended meanwhile, so its payout is worked out again without the refund.
 */
const releaseRefund = (refund: PaymentRefund, refusedAt?: Date) => finishRefund(refund, { status: "FAILED", refusedAt }, async (tx) => {
  const payment = await tx.transaction.findUniqueOrThrow({ where: { id: refund.transactionId }, select: { refundedAmount: true } });
  const refundedAmount = round2((payment.refundedAmount ?? 0) - refund.amount);
  await tx.transaction.update({ where: { id: refund.transactionId }, data: { refundedAmount: refundedAmount > 0 ? refundedAmount : null, status: "SUCCESS" } });
  if (refusedAt) await restorePayoutAfterRefusedRefund(tx, refund.transactionId);
});

/** Its refund key now has a refund on this payment again, so the refused one needs nothing more. */
async function clearRefusal(refundKey: string, transactionIds: string[]) {
  await prisma.paymentRefund.updateMany({ where: { refundKey, transactionId: { in: transactionIds }, ...refundsRefusedWhere }, data: { refusedAt: null } });
}

/** `accepted`: Cashfree has the refund but hasn't finished it, so it needs no resend and other refunds can go ahead. */
type Reconciled = { status: PaymentRefund["status"]; settledHere: boolean; accepted?: boolean };

/**
 * Settles a refund whose outcome was unknown (M3): an offline refund the admin recorded is final; a Cashfree refund is
 * looked up there. Only a processed refund succeeds; refused ones, and ones Cashfree still has no record of after a
 * grace period, are released. Anything else stays pending, so its documents wait until the money has gone back.
 * `late`: the request that made the refund is over, so a refusal is listed for staff instead of thrown.
 */
async function reconcileRefund(refund: PaymentRefund, options: { late: boolean }): Promise<Reconciled> {
  const now = new Date();
  if (refund.status !== "PENDING") return { status: refund.status, settledHere: false };
  if (refund.method === "MANUAL") return { status: "SUCCEEDED", settledHere: await settleRefund(refund) };
  const payment = await prisma.transaction.findUnique({ where: { id: refund.transactionId }, select: { cfOrderId: true } });
  if (!payment?.cfOrderId) return { status: "PENDING", settledHere: false };
  let state: CashfreeRefundState;
  try {
    state = await cfFetchRefund(payment.cfOrderId, refund.refundId);
  } catch (error) {
    console.warn("[RefundService] Refund status unavailable", { refundId: refund.refundId, error });
    return { status: "PENDING", settledHere: false };
  }
  if (state === "SUCCESS") return { status: "SUCCEEDED", settledHere: await settleRefund(refund) };
  if (state === "PENDING") return { status: "PENDING", settledHere: false, accepted: true };
  if (state === "FAILED" || now.getTime() - refund.createdAt.getTime() > MISSING_REFUND_GRACE_MS) {
    await releaseRefund(refund, options.late ? now : undefined);
    return { status: "FAILED", settledHere: false };
  }
  return { status: "PENDING", settledHere: false };
}

/** Sends one claimed refund to Cashfree (or records an offline one) and settles it once Cashfree has processed it; an unknown outcome keeps the claim (M3). */
async function executeRefund(refund: PaymentRefund, cfOrderId: string | null): Promise<Reconciled> {
  if (refund.method === "MANUAL") return { status: "SUCCEEDED", settledHere: await settleRefund(refund) };
  let state: CashfreeRefundState;
  try {
    state = await cfCreateRefund({ order_id: cfOrderId!, refund_amount: refund.amount, refund_id: refund.refundId, refund_note: refund.note });
  } catch (error) {
    const outcome = refundCallOutcome(error);
    if (outcome === "rejected") {
      await releaseRefund(refund);
      throw error;
    }
    console.warn("[RefundService] Refund outcome unknown; reconciling with Cashfree", { refundId: refund.refundId, outcome, error });
    const reconciled = await reconcileRefund(refund, { late: false });
    if (reconciled.status === "SUCCEEDED" || reconciled.accepted) return reconciled;
    if (reconciled.status === "FAILED") throw error;
    throw new UserFacingError(UNCONFIRMED_MESSAGE, 409);
  }
  if (state === "SUCCESS") return { status: "SUCCEEDED", settledHere: await settleRefund(refund) };
  if (state === "FAILED") {
    await releaseRefund(refund);
    throw new UserFacingError(REFUSED_MESSAGE, 409);
  }
  return { status: "PENDING", settledHere: false, accepted: true };
}

export type RefundResult = {
  refunded: number;
  /** Accepted by Cashfree but not processed yet; the sweep settles and documents it. */
  pending: number;
  vouchers: Array<{ voucher: PaymentVoucher; attachment?: { filename: string; content: string } }>;
  creditNotes: Invoice[];
};

const emptyResult = (): RefundResult => ({ refunded: 0, pending: 0, vouchers: [], creditNotes: [] });

async function markDocumented(refundIds: string[], error?: unknown) {
  await prisma.paymentRefund.updateMany({
    where: { id: { in: refundIds } },
    data: error ? { documentError: (error instanceof Error ? error.message : String(error)).slice(0, 500) } : { documentedAt: new Date(), documentError: null },
  });
}

/**
 * Fixes a new batch's credit note key on its refunds before the credit note is issued, so a retry reuses it. False when
 * another run keyed some of them first; that run documents them.
 */
async function claimCreditNoteKey(refundIds: string[], creditNoteKey: string) {
  const keyed = await prisma.paymentRefund.updateMany({
    where: { id: { in: refundIds }, OR: [{ creditNoteKey: null }, { creditNoteKey: { isSet: false } }] },
    data: { creditNoteKey },
  });
  return keyed.count === refundIds.length;
}

/** Issues one credit note against an invoice for a batch of refunds (`creditNoteBatches`), and records the outcome on them. */
async function creditRefunds(invoiceId: string, batch: CreditNoteBatch<PaymentRefund>, result: RefundResult) {
  const refundIds = batch.refunds.map((refund) => refund.id);
  if (batch.isNew && !await claimCreditNoteKey(refundIds, batch.creditNoteKey)) return;
  await InvoiceService.issueCreditNote({
    invoiceId,
    transactionId: batch.refunds[0].transactionId,
    amount: round2(batch.refunds.reduce((sum, refund) => sum + refund.amount, 0)),
    reason: batch.refunds[batch.refunds.length - 1].note,
    refundKey: batch.creditNoteKey,
    emailSkipped: batch.refunds.every((refund) => refund.emailSkipped === true),
  })
    .then(async (creditNote) => {
      result.creditNotes.push(creditNote);
      await markDocumented(refundIds);
    })
    .catch(async (error) => {
      console.error("[RefundService] Credit note failed", { invoiceId, error });
      await markDocumented(refundIds, error);
    });
}

/** Payments of V2 damage charges: no GST was charged on them, so returning one needs no refund voucher. */
async function v2DamagePayments(transactionIds: string[]) {
  const payments = await prisma.transaction.findMany({
    where: { id: { in: transactionIds }, purpose: "ADDITIONAL_CHARGE" },
    select: { id: true, purpose: true, metadata: true, reservation: { select: { invoiceFlow: true } } },
  });
  return new Set(payments.filter((payment) => isV2DamagePayment(payment.reservation, payment)).map((payment) => payment.id));
}

/**
 * Documents succeeded refunds once each (plan section 3): a refund voucher naming the receipt it reverses before the
 * payment is invoiced, otherwise one credit note per invoice for the refunds of one refund key documented together. The
 * credit note's key is fixed on those refunds when first issued (`creditNoteBatches`), so a retry finds the same credit
 * note and a refund of the same key settled later gets its own. A failure is recorded on the refund, so
 * `RefundService.documentPendingRefunds` regenerates it.
 */
async function documentRefunds(refunds: PaymentRefund[], result: RefundResult) {
  if (refunds.length === 0) return;
  const creditedByInvoice = new Map<string, PaymentRefund[]>();
  const damagePayments = await v2DamagePayments(refunds.map((refund) => refund.transactionId));
  for (const refund of refunds) {
    if (damagePayments.has(refund.transactionId)) {
      await markDocumented([refund.id]);
      continue;
    }
    const invoice = await InvoiceService.findCustomerInvoiceCovering(refund.transactionId);
    if (invoice) {
      creditedByInvoice.set(invoice.id, [...(creditedByInvoice.get(invoice.id) ?? []), refund]);
      continue;
    }
    await PaymentVoucherService.ensureRefundVoucherForTransaction(refund.transactionId, refund.note, { refundId: refund.refundId, amount: refund.amount, emailSkipped: refund.emailSkipped === true })
      .then(async (voucher) => {
        result.vouchers.push(voucher);
        await markDocumented([refund.id]);
      })
      .catch(async (error) => {
        console.error("[RefundService] Refund voucher failed", { refundId: refund.refundId, error });
        await markDocumented([refund.id], error);
      });
  }
  for (const [invoiceId, credited] of creditedByInvoice) {
    for (const batch of creditNoteBatches(credited)) await creditRefunds(invoiceId, batch, result);
  }
}

/** Adds what was refunded to the booking's running total atomically, so concurrent refunds can't overwrite each other (M4). */
async function recordBookingRefund(reservationId: string, refunded: number, note: string) {
  if (refunded <= 0) return;
  await prisma.reservation.updateMany({ where: { id: reservationId, OR: [{ refundAmount: null }, { refundAmount: { isSet: false } }] }, data: { refundAmount: 0 } });
  await prisma.reservation.update({
    where: { id: reservationId },
    data: { refundAmount: { increment: refunded }, refundRecordedAt: new Date(), refundNote: note.slice(0, 500) },
  });
}

/** Reconciles pending refunds; each one that went through is added to its booking's total and documented. True when Cashfree couldn't say what happened to some of them. */
async function confirmPendingRefunds(where: Prisma.PaymentRefundWhereInput, resultFor: (refund: PaymentRefund) => RefundResult, limit?: number) {
  const pending = await prisma.paymentRefund.findMany({ where: { ...where, status: "PENDING" }, orderBy: [{ checkedAt: "asc" }, { createdAt: "asc" }], take: limit });
  await prisma.paymentRefund.updateMany({ where: { id: { in: pending.map((refund) => refund.id) } }, data: { checkedAt: new Date() } });
  let unconfirmed = false;
  for (const refund of pending) {
    const reconciled = await reconcileRefund(refund, { late: true });
    if (reconciled.status === "PENDING" && !reconciled.accepted) unconfirmed = true;
    if (!reconciled.settledHere) continue;
    await recordBookingRefund(refund.reservationId, refund.amount, refund.note);
    await documentRefunds([refund], resultFor(refund));
  }
  return unconfirmed;
}

export class RefundService {
  /**
   * Refunds part or all of a booking, newest payment first (plan section 6), through Cashfree, or for an offline payment
   * as a manual refund the admin records (no Cashfree call). `transactionIds` limits it to those payments. `refundKey`
   * makes it idempotent: `amount` is the total for the key, so a repeat refunds only what an earlier, partly failed
   * attempt left (from the payments it didn't reach) and a completed request is returned as it was.
   * Refunds stop once the studio's payout is claimed or sent.
   */
  static async refund(params: {
    reservationId: string;
    amount: number | "ALL";
    note: string;
    refundKey: string;
    transactionIds?: string[];
    manual?: ManualRefund;
    /** False when staff chose not to email the refund's documents. */
    email?: boolean;
  }): Promise<RefundResult> {
    const result = emptyResult();
    if (await confirmPendingRefunds({ reservationId: params.reservationId }, (refund) => (refund.refundKey === params.refundKey ? result : emptyResult()))) {
      throw new UserFacingError(UNCONFIRMED_MESSAGE, 409);
    }

    const made = await prisma.paymentRefund.findMany({ where: { reservationId: params.reservationId, refundKey: params.refundKey, status: { in: ["SUCCEEDED", "PENDING"] } } });
    const done = made.filter((refund) => refund.status === "SUCCEEDED");
    result.refunded = round2(done.reduce((sum, refund) => sum + refund.amount, 0));
    result.pending = round2(made.reduce((sum, refund) => sum + refund.amount, 0) - result.refunded);
    const shortfall = params.amount === "ALL" ? null : round2(params.amount - result.refunded - result.pending);
    if (shortfall !== null && shortfall <= 0) {
      await documentRefunds(done.filter((refund) => !refund.documentedAt), result);
      return result;
    }

    const alreadyRefunded = new Set(made.map((refund) => refund.transactionId));
    const payments = (await bookingPayments(params.reservationId, params.transactionIds)).filter((payment) => !alreadyRefunded.has(payment.id));
    const available = payments.filter((payment) => payment.refundable > 0);
    const refundable = round2(available.reduce((sum, payment) => sum + payment.refundable, 0));
    const amount = shortfall ?? refundable;
    if (amount <= 0) return result;
    if (amount > refundable) throw new UserFacingError(`Only ${refundable.toFixed(2)} is left to refund on this booking.`);

    const allocations = allocateRefund(amount, available).map((allocation) => ({ ...allocation, payment: payments.find((candidate) => candidate.id === allocation.id)! }));
    if (!params.manual && allocations.some(({ payment }) => !payment.cfOrderId)) throw new UserFacingError(MANUAL_REFUND_NEEDED_MESSAGE, 409);

    const succeeded: PaymentRefund[] = [];
    try {
      for (const { payment, ...allocation } of allocations) {
        const claimed = await claimRefund(payment, allocation.amount, {
          refundKey: params.refundKey,
          reservationId: params.reservationId,
          note: params.note,
          manual: payment.cfOrderId ? undefined : params.manual,
          emailSkipped: params.email === false,
        });
        const outcome = await executeRefund(claimed, payment.cfOrderId);
        await clearRefusal(params.refundKey, [payment.id]);
        if (outcome.settledHere) succeeded.push(claimed);
        if (outcome.status === "SUCCEEDED") result.refunded = round2(result.refunded + allocation.amount);
        else result.pending = round2(result.pending + allocation.amount);
      }
    } finally {
      await recordBookingRefund(params.reservationId, round2(succeeded.reduce((sum, refund) => sum + refund.amount, 0)), params.note);
      await documentRefunds(succeeded, result);
    }
    return result;
  }

  /** The invoice-retry sweep: reconciles refunds whose Cashfree outcome was unknown, then generates refund vouchers and credit notes that failed. */
  static async documentPendingRefunds(limit = 100) {
    await confirmPendingRefunds({}, () => emptyResult(), limit);
    const undocumented = await prisma.paymentRefund.findMany({ where: refundsMissingDocumentsWhere, orderBy: { createdAt: "asc" }, take: limit, select: { id: true } });
    const results: Array<{ id: string; ok: boolean }> = [];
    for (const refund of undocumented) {
      results.push({ id: refund.id, ok: await this.retryRefundDocuments(refund.id) });
    }
    return results;
  }

  /** Sends a refund Cashfree refused after accepting it again, with the others refused alongside it, under its own key so nothing is refunded twice. */
  static async resendRefused(paymentRefundId: string) {
    const refused = await prisma.paymentRefund.findFirst({ where: { id: paymentRefundId, ...refundsRefusedWhere } });
    if (!refused) throw new UserFacingError("This refund was already sent again. Refresh to see it.", 409);
    const { reservationId, refundKey } = refused;
    const siblings = await prisma.paymentRefund.findMany({ where: { reservationId, refundKey, OR: [{ status: { in: ["SUCCEEDED", "PENDING"] } }, refundsRefusedWhere] } });
    const made = siblings.filter((refund) => refund.status !== "FAILED");
    const madeOn = new Set(made.map((refund) => refund.transactionId));
    const owed = siblings.filter((refund) => refund.status === "FAILED" && !madeOn.has(refund.transactionId));
    await clearRefusal(refundKey, [...madeOn]);
    return await this.refund({
      reservationId,
      amount: round2([...made, ...owed].reduce((sum, refund) => sum + refund.amount, 0)),
      note: refused.note,
      refundKey,
      transactionIds: owed.map((refund) => refund.transactionId),
      email: refused.emailSkipped !== true,
    });
  }

  /** Generates the refund voucher or credit note of one succeeded refund (with the refunds made alongside it); true once it exists. */
  static async retryRefundDocuments(paymentRefundId: string) {
    const refund = await prisma.paymentRefund.findUnique({ where: { id: paymentRefundId } });
    if (!refund || refund.status !== "SUCCEEDED") return false;
    if (refund.documentedAt) return true;
    const siblings = await prisma.paymentRefund.findMany({ where: { reservationId: refund.reservationId, refundKey: refund.refundKey, status: "SUCCEEDED" } });
    await documentRefunds(siblings.filter((sibling) => sibling.id === refund.id || !sibling.documentedAt), emptyResult());
    const after = await prisma.paymentRefund.findUnique({ where: { id: refund.id }, select: { documentedAt: true } });
    return Boolean(after?.documentedAt);
  }
}
