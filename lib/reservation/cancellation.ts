import "server-only";

import type { Prisma } from "@prisma/client";

import { deliverableEmail } from "@/lib/email/placeholder";
import { sendBookingCancelledCustomer, sendBookingCancelledOwner } from "@/lib/email/templates";
import { UserFacingError } from "@/lib/errors";
import { refundsPastCreditNoteLimit } from "@/lib/invoice/creditNoteSeller";
import { InvoiceService } from "@/lib/invoice/service";
import { roundMoney as round2 } from "@/lib/money";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { CANCELLATION_COMMISSION } from "@/lib/payout/commission";
import { payoutDueAfterCompletion } from "@/lib/payout/dueDate";
import { payoutGstOwner } from "@/lib/payout/ownerPayout";
import { recordStudioRecovery } from "@/lib/payout/recovery";
import { payoutNotClaimedWhere } from "@/lib/payout/service";
import { bookingPayoutWhere, payoutTransactionSelect, transactionPayoutFields, v2PayoutDueAt } from "@/lib/payout/transactionPayout";
import { amountBeforeGst } from "@/lib/pricing";
import prisma from "@/lib/prismadb";
import { refundAmountFor } from "@/lib/refund/allocate";
import { refundablePayments, RefundService } from "@/lib/refund/service";
import { ReservationService } from "@/lib/reservation/service";
import { formatReservationDate } from "@/lib/reservation/time";
import { auditService } from "@/lib/security/audit";
import { WhatsappService } from "@/lib/whatsapp/service";

import { bookingStartAt, canCancel, cancellationFee, type CancellationKind, cancelledStatus, inFreeCancellationWindow, refundShare } from "./cancellationPolicy";
import {
  type CancelledBookingTask,
  closeCancellation,
  notifyCancellationOnce,
  openCancellation,
  type OwedRefund,
  parseCancellationTask,
  payOwedRefund,
  undoneCancellation,
} from "./cancellationTask";
import { cancellationRefundKey, cancellationSettledBefore, goodwillRefundKey } from "./refundKeys";

export type CancellationQuote = {
  kind: CancellationKind;
  paid: number;
  refund: number;
  /** The policy's share of the payment, before any cancellation fee. */
  refundPercent: number;
  /** Kept by ContCave from an otherwise full refund. */
  cancellationFee: number;
  /** Booking value before GST: the cap on a misrepresentation recovery. */
  bookingValue: number;
  /** A request the studio hasn't approved yet: always refunded in full. */
  pendingApproval: boolean;
  /** Paid offline: ContCave staff record how the refund was returned instead of a Cashfree refund. */
  manualRefund: boolean;
  /** The customer booked less than 24 hours ago. */
  freeWindow: boolean;
  /** Shown to staff: the refund's credit note is past the GST time limit, so it can't carry GST. */
  creditNotePastLimit: boolean;
  blockedReason: string | null;
};

/** How staff returned an offline payment's refund (bank transfer, cash, UPI) and its reference. */
export type ManualRefundDetails = { mode: string; reference?: string | null };

const OFFLINE_CANCEL_MESSAGE = "This booking was paid offline, so ContCave cancels it. Contact ContCave support.";

/** Who is acting: the booking's customer, its studio owner, or ContCave staff. */
export type CancellationActor = { id: string; staff: boolean };

const REASONS: Record<CancellationKind, string> = {
  CUSTOMER: "Cancelled by the customer",
  STUDIO: "Cancelled by the studio",
  MISREPRESENTATION: "Studio misrepresented or inaccessible",
};

const bookingInclude = {
  user: true,
  listing: { include: { user: { include: { paymentDetails: { select: { id: true, companyName: true, gstin: true } } } } } },
} satisfies Prisma.ReservationInclude;

type Booking = Prisma.ReservationGetPayload<{ include: typeof bookingInclude }>;

async function loadBooking(reservationId: string) {
  const booking = await prisma.reservation.findUnique({ where: { id: reservationId }, include: bookingInclude });
  if (!booking) throw new UserFacingError("Booking not found", 404);
  return booking;
}

function assertActor(booking: Booking, kind: CancellationKind, actor: CancellationActor) {
  if (actor.staff) return;
  const allowed = (kind === "CUSTOMER" && booking.userId === actor.id) || (kind === "STUDIO" && booking.listing.userId === actor.id);
  if (!allowed) throw new UserFacingError("You can't cancel this booking", 403);
}

async function quoteFor(booking: Booking, kind: CancellationKind, actor: CancellationActor, now: Date): Promise<CancellationQuote> {
  const pendingApproval = booking.status === "PENDING_APPROVAL";
  const empty = { kind, paid: 0, refund: 0, refundPercent: 0, cancellationFee: 0, bookingValue: 0, pendingApproval, manualRefund: false, freeWindow: false, creditNotePastLimit: false };
  if (!canCancel(booking, kind, { now, staff: actor.staff })) return { ...empty, blockedReason: "This booking can no longer be cancelled here." };
  const startAt = bookingStartAt(booking);
  if (!startAt) return { ...empty, blockedReason: "This booking's schedule is invalid." };
  let payments: Awaited<ReturnType<typeof refundablePayments>>;
  try {
    payments = await refundablePayments(booking.id);
  } catch (error) {
    if (error instanceof UserFacingError) return { ...empty, blockedReason: error.message };
    throw error;
  }
  const times = { confirmedAt: booking.approvedAt ?? booking.createdAt, startAt };
  const share = pendingApproval ? 1 : refundShare(kind, times, now);
  const manualRefund = payments.some((payment) => payment.manual);
  const paid = round2(payments.reduce((sum, payment) => sum + payment.refundable, 0));
  const fee = pendingApproval ? 0 : cancellationFee(kind, share, paid, booking.cancellationFeePercent);
  return {
    kind,
    pendingApproval,
    manualRefund,
    paid,
    refund: round2(refundAmountFor(share, payments) - fee),
    cancellationFee: fee,
    refundPercent: share * 100,
    freeWindow: kind === "CUSTOMER" && !pendingApproval && inFreeCancellationWindow(times.confirmedAt, startAt, now),
    creditNotePastLimit: actor.staff && share > 0 && await refundsPastCreditNoteLimit(booking.id, payments.map((payment) => payment.id), now),
    bookingValue: round2(payments.reduce((sum, payment) => sum + amountBeforeGst(payment.amount), 0)),
    blockedReason: payments.length === 0 ? "Nothing was paid for this booking." : manualRefund && !actor.staff ? OFFLINE_CANCEL_MESSAGE : null,
  };
}

/** The studio is paid its share of a kept cancellation fee (30% or 80% of the booking value), with 20% commission. The fee on a full refund is all commission. True when the studio is owed something. */
async function schedulePayoutsOfKeptFee(booking: Booking) {
  const kept = await prisma.transaction.findMany({
    where: { reservationId: booking.id, ...bookingPayoutWhere, ...payoutNotClaimedWhere },
    select: payoutTransactionSelect,
  });
  let studioPaid = false;
  for (const transaction of kept) {
    const fields = await transactionPayoutFields(prisma, {
      reservation: booking,
      transaction,
      legacyGstOwner: () => payoutGstOwner(transaction, null),
      commission: CANCELLATION_COMMISSION,
    });
    const payoutDueAt = v2PayoutDueAt(fields, booking.listing.user.paymentDetails ? payoutDueAfterCompletion(booking.cancelledAt!) : null);
    await prisma.transaction.update({ where: { id: transaction.id }, data: { ...fields, payoutDueAt } });
    studioPaid ||= fields.payoutAmountToOwner > 0;
  }
  return studioPaid;
}

async function notifyCancellation(booking: Booking, task: CancelledBookingTask, { refund }: OwedRefund, studioPaid: boolean) {
  const date = formatReservationDate(booking.startDate);
  const reason = REASONS[task.kind];
  const customerEmail = deliverableEmail(booking.user.email);
  const tasks: Array<Promise<unknown>> = [];
  if (customerEmail) {
    const attachments = refund.vouchers.flatMap((voucher) => (voucher.attachment ? [voucher.attachment] : []));
    tasks.push(sendBookingCancelledCustomer({
      toEmail: customerEmail,
      toName: booking.user.name || "Valued Customer",
      studioName: booking.listing.title,
      startDate: date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      paid: task.paid,
      refund: task.refund,
      cancellationFee: task.cancellationFee,
      reason,
      attachments,
    }).then(
      () => Promise.all(refund.vouchers.map(({ voucher }) => PaymentVoucherService.markEmailSent(voucher.id))),
      (error) => Promise.all(refund.vouchers.map(({ voucher }) => PaymentVoucherService.markEmailFailed(voucher.id, error))),
    ));
  }
  tasks.push(...refund.creditNotes.map((creditNote) => InvoiceService.sendInvoiceEmail(creditNote.id)));
  const owner = booking.listing.user;
  if (owner.email) {
    tasks.push(sendBookingCancelledOwner({
      toEmail: owner.email,
      toName: owner.name || "Studio Owner",
      studioName: booking.listing.title,
      bookingId: booking.bookingId,
      startDate: date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      bookingValue: task.bookingValue,
      reason,
      studioPaid,
      timeBlocked: task.kind === "STUDIO",
    }));
  }
  if (task.kind === "CUSTOMER" && owner.phone) {
    tasks.push(WhatsappService.sendBookingCancelledHost(owner.phone, {
      hostName: owner.name || "Host",
      customerName: booking.user.name || "Customer",
      listingTitle: booking.listing.title,
      startDate: date,
      idempotencyKey: `cancel_host_${booking.id}`,
    }));
  }
  for (const result of await Promise.allSettled(tasks)) {
    if (result.status === "rejected") console.error("[CancellationService] Notification failed", result.reason);
  }
}

/** A studio that cancels can't sell the same time to someone else. */
async function keepTimeBlocked(booking: Booking) {
  if (await prisma.listingBlock.count({ where: { cancelledReservationId: booking.id } })) return;
  await prisma.listingBlock.create({
    data: {
      listingId: booking.listingId,
      date: booking.startDate,
      startTime: booking.startTime,
      endTime: booking.endTime,
      setIds: booking.setIds,
      reason: `Booking ${booking.bookingId} cancelled by the studio`,
      cancelledReservationId: booking.id,
    },
  });
}

async function writeSystemMessage(reservationId: string, text: string) {
  await prisma.reservationChatMessage.create({ data: { reservationId, kind: "SYSTEM", text } }).catch((error) => {
    console.error("[CancellationService] System message failed", error);
  });
}

export class CancellationService {
  static async quote(reservationId: string, kind: CancellationKind, actor: CancellationActor): Promise<CancellationQuote> {
    const booking = await loadBooking(reservationId);
    assertActor(booking, kind, actor);
    return await quoteFor(booking, kind, actor, new Date());
  }

  /**
   * Cancels a confirmed booking under the cancellation policy: refunds through Cashfree with refund vouchers (or credit notes
   * once invoiced), a tax invoice for any fee kept, the studio's share of that fee paid out, and for a misrepresented
   * studio the rebooking cost recorded for recovery from its later payouts.
   */
  static async cancel(params: {
    reservationId: string;
    kind: CancellationKind;
    actor: CancellationActor;
    recovery?: { amount: number; reason: string };
    /** Required when the booking was paid offline: how staff returned the refund. */
    manualRefund?: ManualRefundDetails;
  }): Promise<{ status: string; refund: number }> {
    const booking = await loadBooking(params.reservationId);
    assertActor(booking, params.kind, params.actor);
    const now = new Date();
    const quote = await quoteFor(booking, params.kind, params.actor, now);
    if (quote.blockedReason) throw new UserFacingError(quote.blockedReason, 409);
    if (quote.pendingApproval) {
      await ReservationService.cancel(booking.id, params.actor.id);
      return { status: "CANCELLED", refund: quote.refund };
    }
    if (params.recovery && params.recovery.amount > quote.bookingValue) {
      throw new UserFacingError(`The recovery can't be more than the booking value of ${quote.bookingValue.toFixed(2)}.`);
    }

    const task: CancelledBookingTask = {
      type: "BOOKING",
      kind: params.kind,
      actorId: params.actor.id,
      staff: params.actor.staff,
      paid: quote.paid,
      refund: quote.refund,
      cancellationFee: quote.cancellationFee,
      bookingValue: quote.bookingValue,
      recovery: params.kind === "MISREPRESENTATION" && params.recovery && params.recovery.amount > 0 ? params.recovery : null,
      manualRefund: params.manualRefund ? { mode: params.manualRefund.mode, reference: params.manualRefund.reference ?? null } : null,
    };
    const cancelled = { status: cancelledStatus(quote.refund / quote.paid), cancelledAt: now };
    const claimed = await prisma.reservation.updateMany({
      where: { id: booking.id, status: booking.status },
      data: { ...cancelled, ...openCancellation(task, now) },
    });
    if (claimed.count !== 1) throw new UserFacingError("This booking changed while it was being cancelled. Refresh and try again.", 409);

    const { refund } = await this.complete({ ...booking, ...cancelled }, task, () => prisma.reservation.updateMany({
      where: { id: booking.id, status: cancelled.status },
      data: { status: booking.status, cancelledAt: null, ...undoneCancellation },
    }));
    return { status: cancelled.status, refund: round2(refund.refunded + refund.pending) };
  }

  /**
   * Everything a claimed cancellation still has to do. Each step is safe to repeat, so the request that made the
   * cancellation and the sweep that finishes an interrupted one run the same code; the customer and studio are told once.
   */
  private static async complete(booking: Booking, task: CancelledBookingTask, undo?: () => Promise<unknown>): Promise<OwedRefund> {
    const reason = REASONS[task.kind];
    const owed = await payOwedRefund({
      reservationId: booking.id,
      amount: task.refund,
      note: reason,
      refundKey: cancellationRefundKey(booking.id, booking.cancelledAt!),
      manual: task.manualRefund ? { ...task.manualRefund, recordedById: task.actorId } : undefined,
      undo,
    });

    const keepsFee = booking.status !== "REFUNDED";
    const studioPaid = keepsFee && await schedulePayoutsOfKeptFee(booking);
    if (task.kind === "STUDIO") await keepTimeBlocked(booking);
    await prisma.reservationSlot.deleteMany({ where: { reservationId: booking.id } });
    if (task.recovery) {
      await recordStudioRecovery({ ownerId: booking.listing.userId, reservationId: booking.id, ...task.recovery, createdById: task.actorId });
    }
    if (keepsFee) {
      await InvoiceService.issueBookingEndInvoices(booking.id).catch((error) => console.error("[CancellationService] Cancellation invoice failed", error));
    }
    const told = await notifyCancellationOnce(booking.id, async () => {
      if (task.staff) await this.audit(booking.id, task, owed);
      await writeSystemMessage(booking.id, `${reason}. ${task.refund > 0 ? `Refund of Rs. ${task.refund.toFixed(2)} issued.` : "No refund is due."}`);
      await notifyCancellation(booking, task, owed, studioPaid);
    });
    if (owed.settled && told) await closeCancellation(booking.id);
    return owed;
  }

  private static async audit(reservationId: string, task: CancelledBookingTask, { refund }: OwedRefund) {
    await auditService.log({
      userId: task.actorId,
      action: "BOOKING_CANCELLED",
      resource: "Reservation",
      resourceId: reservationId,
      metadata: {
        kind: task.kind,
        refund: refund.refunded,
        refundPending: refund.pending,
        recovery: task.recovery?.amount ?? 0,
        recoveryReason: task.recovery?.reason ?? null,
        manualRefundMode: task.manualRefund?.mode ?? null,
        manualRefundReference: task.manualRefund?.reference ?? null,
      },
    });
  }

  /** What ContCave can still refund on a booking, newest payment first, and whether its credit note would be past the GST time limit. */
  static async refundQuote(reservationId: string) {
    await loadBooking(reservationId);
    try {
      const payments = await refundablePayments(reservationId);
      const refundable = round2(payments.reduce((sum, payment) => sum + payment.refundable, 0));
      return { refundable, manualRefund: payments.some((payment) => payment.manual), creditNotePastLimit: await refundsPastCreditNoteLimit(reservationId, payments.map((payment) => payment.id)), blockedReason: refundable > 0 ? null : "Nothing is left to refund on this booking." };
    } catch (error) {
      if (error instanceof UserFacingError) return { refundable: 0, manualRefund: false, creditNotePastLimit: false, blockedReason: error.message };
      throw error;
    }
  }

  /**
   * Finishes cancellations and declined requests that were interrupted, or whose refund Cashfree refused or hasn't
   * processed yet, under the cancellation's own refund key so nothing is refunded twice. Ones still being made (opened in
   * the last `CANCELLATION_SETTLE_MS`) are left to the request making them. The booking's payouts wait until then
   * (`PayoutService`). Run by the invoice-retry sweep.
   */
  static async finishCancellations(limit = 50, now = new Date()) {
    const settledBefore = cancellationSettledBefore(now);
    const bookings = await prisma.reservation.findMany({
      where: {
        OR: [
          { cancellationOpenedAt: { not: null, lte: settledBefore } },
          { cancellationRefundDue: { gt: 0 }, cancelledAt: { not: null, lte: settledBefore } },
        ],
      },
      include: bookingInclude,
      orderBy: { updatedAt: "asc" },
      take: limit,
    });
    const results: Array<{ id: string; status: "finished" | "skipped" | "failed"; error?: string }> = [];
    for (const booking of bookings) {
      try {
        const { settled, error } = await this.finish(booking);
        if (error) throw error;
        if (!settled) await this.checkLater(booking.id);
        results.push({ id: booking.id, status: settled ? "finished" : "skipped" });
      } catch (error) {
        console.error("[CancellationService] Cancellation still incomplete", { reservationId: booking.id, error });
        await this.checkLater(booking.id);
        results.push({ id: booking.id, status: "failed", error: error instanceof Error ? error.message : String(error) });
      }
    }
    return results;
  }

  /** The sweep takes the least recently updated first, so one that is still waiting goes behind the others. */
  private static async checkLater(reservationId: string) {
    await prisma.reservation.update({ where: { id: reservationId }, data: { updatedAt: new Date() } });
  }

  /** Cancellations made before their task was recorded only have a refund left to finish. */
  private static async finish(booking: Booking): Promise<OwedRefund> {
    const task = parseCancellationTask(booking.cancellationTask);
    if (task?.type === "REQUEST") return await ReservationService.finishWithdrawal(booking.id, task);
    if (!booking.cancelledAt) throw new Error("The cancelled booking has no cancellation time");
    if (task) return await this.complete(booking, task);
    const refundKey = cancellationRefundKey(booking.id, booking.cancelledAt);
    const earlier = await prisma.paymentRefund.findFirst({ where: { reservationId: booking.id, refundKey }, select: { note: true } });
    return await payOwedRefund({ reservationId: booking.id, amount: booking.cancellationRefundDue ?? 0, note: earlier?.note ?? "Booking cancelled", refundKey });
  }

  /** Staff send a refund again that Cashfree refused after accepting it. */
  static async resendRefusedRefund(paymentRefundId: string, actorId: string) {
    const refund = await RefundService.resendRefused(paymentRefundId);
    await auditService.log({
      userId: actorId,
      action: "BOOKING_REFUND_RESENT",
      resource: "PaymentRefund",
      resourceId: paymentRefundId,
      metadata: { amount: refund.refunded, pending: refund.pending },
    });
  }

  /**
   * A goodwill refund ContCave issues from a booking: a refund voucher before the invoice, a credit note after it. The
   * studio's pending payout shrinks with it as each refund settles. `idempotencyKey` is generated once per refund dialog (a UUID), so a double
   * submit refunds once. `transactionIds` limits it to those payments; `email: false` skips the customer emails.
   */
  static async refund(params: {
    reservationId: string;
    amount: number;
    reason: string;
    actorId: string;
    idempotencyKey: string;
    transactionIds?: string[];
    email?: boolean;
    manualRefund?: ManualRefundDetails;
  }) {
    const booking = await loadBooking(params.reservationId);
    const refund = await RefundService.refund({
      reservationId: booking.id,
      amount: params.amount,
      note: params.reason,
      refundKey: goodwillRefundKey(params.idempotencyKey),
      transactionIds: params.transactionIds,
      manual: params.manualRefund ? { ...params.manualRefund, recordedById: params.actorId } : undefined,
      email: params.email,
    });

    await auditService.log({
      userId: params.actorId,
      action: "BOOKING_REFUNDED",
      resource: "Reservation",
      resourceId: booking.id,
      metadata: { amount: refund.refunded, pending: refund.pending, reason: params.reason },
    });
    const emails = params.email === false ? [] : [
      ...refund.vouchers.map(({ voucher }) => PaymentVoucherService.retryVoucherEmail(voucher.id)),
      ...refund.creditNotes.map((creditNote) => InvoiceService.sendInvoiceEmail(creditNote.id)),
    ];
    for (const result of await Promise.allSettled(emails)) {
      if (result.status === "rejected") console.error("[CancellationService] Refund email failed", result.reason);
    }
    return {
      refund: refund.refunded,
      pending: refund.pending,
      creditNotes: refund.creditNotes.length,
      vouchers: refund.vouchers.length,
      creditNoteIds: refund.creditNotes.map((creditNote) => creditNote.id),
      refundVoucherIds: refund.vouchers.map(({ voucher }) => voucher.id),
    };
  }
}
