import "server-only";

import type { Prisma } from "@prisma/client";

import { deliverableEmail } from "@/lib/email/placeholder";
import { sendBookingCancelledCustomer, sendBookingCancelledOwner } from "@/lib/email/templates";
import { UserFacingError } from "@/lib/errors";
import { isV2 } from "@/lib/invoice/flow";
import { InvoiceService } from "@/lib/invoice/service";
import { roundMoney as round2 } from "@/lib/money";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { CANCELLATION_COMMISSION } from "@/lib/payout/commission";
import { payoutDueAfterCompletion } from "@/lib/payout/dueDate";
import { payoutGstOwner } from "@/lib/payout/ownerPayout";
import { recordStudioRecovery } from "@/lib/payout/recovery";
import { payoutTransactionSelect, transactionPayoutFields, v2PayoutDueAt } from "@/lib/payout/transactionPayout";
import { amountBeforeGst } from "@/lib/pricing";
import prisma from "@/lib/prismadb";
import { refundAmountFor } from "@/lib/refund/allocate";
import { refundablePayments, type RefundResult, RefundService } from "@/lib/refund/service";
import { ReservationService } from "@/lib/reservation/service";
import { formatReservationDate } from "@/lib/reservation/time";
import { auditService } from "@/lib/security/audit";
import { WhatsappService } from "@/lib/whatsapp/service";

import { bookingStartAt, canCancel, type CancellationKind, cancelledStatus, refundShare } from "./cancellationPolicy";
import { cancellationRefundKey, cancellationSettledBefore, goodwillRefundKey } from "./refundKeys";

export type CancellationQuote = {
  kind: CancellationKind;
  paid: number;
  refund: number;
  refundPercent: number;
  /** Booking value before GST: the cap on a misrepresentation recovery. */
  bookingValue: number;
  /** A request the studio hasn't approved yet: always refunded in full. */
  pendingApproval: boolean;
  /** Paid offline: ContCave staff record how the refund was returned instead of a Cashfree refund. */
  manualRefund: boolean;
  blockedReason: string | null;
};

/** How staff returned an offline payment's refund (bank transfer, cash, UPI) and its reference. */
export type ManualRefundDetails = { mode: string; reference?: string | null };

const OFFLINE_CANCEL_MESSAGE ="This booking was paid offline, so ContCave cancels it. Contact ContCave support.";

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
  const empty = { kind, paid: 0, refund: 0, refundPercent: 0, bookingValue: 0, pendingApproval, manualRefund: false };
  if (!canCancel(booking, kind, now)) return { ...empty, blockedReason: "This booking can no longer be cancelled here." };
  const startAt = bookingStartAt(booking);
  if (!startAt) return { ...empty, blockedReason: "This booking's schedule is invalid." };
  let payments: Awaited<ReturnType<typeof refundablePayments>>;
  try {
    payments = await refundablePayments(booking.id);
  } catch (error) {
    if (error instanceof UserFacingError) return { ...empty, blockedReason: error.message };
    throw error;
  }
  const share = pendingApproval ? 1 : refundShare(kind, startAt, now);
  const manualRefund = payments.some((payment) => payment.manual);
  return {
    kind,
    pendingApproval,
    manualRefund,
    paid: round2(payments.reduce((sum, payment) => sum + payment.refundable, 0)),
    refund: refundAmountFor(share, payments),
    refundPercent: share * 100,
    bookingValue: round2(payments.reduce((sum, payment) => sum + amountBeforeGst(payment.amount), 0)),
    blockedReason: payments.length === 0 ? "Nothing was paid for this booking." : manualRefund && !actor.staff ? OFFLINE_CANCEL_MESSAGE : null,
  };
}

/** Plan section 4: the studio is paid its share of a kept cancellation fee (30% or 80% of the booking value), with 20% commission. */
async function schedulePayoutsOfKeptFee(booking: Booking, cancelledAt: Date) {
  const kept = await prisma.transaction.findMany({
    where: { reservationId: booking.id, status: "SUCCESS", purpose: { in: ["BASE_BOOKING", "EXTENSION"] } },
    select: payoutTransactionSelect,
  });
  for (const transaction of kept) {
    const fields = await transactionPayoutFields(prisma, {
      reservation: booking,
      transaction,
      legacyGstOwner: () => payoutGstOwner(transaction, null),
      commission: CANCELLATION_COMMISSION,
    });
    const payoutDueAt = v2PayoutDueAt(fields, booking.listing.user.paymentDetails ? payoutDueAfterCompletion(cancelledAt) : null);
    await prisma.transaction.update({ where: { id: transaction.id }, data: { ...fields, payoutDueAt } });
  }
  return kept.length > 0;
}

async function notifyCancellation(booking: Booking, quote: CancellationQuote, refund: RefundResult, studioPaid: boolean) {
  const date = formatReservationDate(booking.startDate);
  const reason = REASONS[quote.kind];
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
      paid: quote.paid,
      refund: refund.refunded,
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
      bookingValue: quote.bookingValue,
      reason,
      studioPaid,
    }));
  }
  if (quote.kind === "CUSTOMER" && owner.phone) {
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
   * Cancels a confirmed V2 booking under plan section 4: refunds through Cashfree with refund vouchers (or credit notes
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

    const status = cancelledStatus(quote.refundPercent / 100);
    const claimed = await prisma.reservation.updateMany({
      where: { id: booking.id, status: booking.status },
      data: { status, cancelledAt: now, cancellationRefundDue: quote.refund > 0 ? quote.refund : null },
    });
    if (claimed.count !== 1) throw new UserFacingError("This booking changed while it was being cancelled. Refresh and try again.", 409);

    const reason = REASONS[params.kind];
    let refund: RefundResult = { refunded: 0, vouchers: [], creditNotes: [] };
    if (quote.refund > 0) {
      const refundKey = cancellationRefundKey(booking.id, now);
      try {
        refund = await RefundService.refund({
          reservationId: booking.id,
          amount: quote.refund,
          note: reason,
          refundKey,
          manual: params.manualRefund ? { ...params.manualRefund, recordedById: params.actor.id } : undefined,
        });
        await prisma.reservation.update({ where: { id: booking.id }, data: { cancellationRefundDue: null } });
      } catch (error) {
        const moved = await prisma.paymentRefund.findMany({ where: { reservationId: booking.id, refundKey, status: { in: ["SUCCEEDED", "PENDING"] } }, select: { amount: true, status: true } });
        if (moved.length === 0) {
          await prisma.reservation.updateMany({ where: { id: booking.id, status }, data: { status: booking.status, cancelledAt: null, cancellationRefundDue: null } });
          throw error;
        }
        // Money already went back, so the cancellation stands; `finishCancellationRefunds` refunds the rest under the same key.
        console.error("[CancellationService] Cancellation refund incomplete; the invoice-retry sweep finishes it", { reservationId: booking.id, error });
        refund = { ...refund, refunded: round2(moved.filter((item) => item.status === "SUCCEEDED").reduce((sum, item) => sum + item.amount, 0)) };
      }
    }

    const studioPaid = status !== "REFUNDED" && await schedulePayoutsOfKeptFee(booking, now);
    await prisma.reservationSlot.deleteMany({ where: { reservationId: booking.id } });
    if (params.kind === "MISREPRESENTATION" && params.recovery && params.recovery.amount > 0) {
      await recordStudioRecovery({ ownerId: booking.listing.userId, reservationId: booking.id, amount: params.recovery.amount, reason: params.recovery.reason, createdById: params.actor.id });
    }
    if (status !== "REFUNDED") {
      await InvoiceService.issueBookingEndInvoices(booking.id).catch((error) => console.error("[CancellationService] Cancellation invoice failed", error));
    }
    if (params.actor.staff) {
      await auditService.log({
        userId: params.actor.id,
        action: "BOOKING_CANCELLED",
        resource: "Reservation",
        resourceId: booking.id,
        metadata: {
          kind: params.kind,
          refund: refund.refunded,
          recovery: params.recovery?.amount ?? 0,
          recoveryReason: params.recovery?.reason ?? null,
          manualRefundMode: params.manualRefund?.mode ?? null,
          manualRefundReference: params.manualRefund?.reference ?? null,
        },
      });
    }
    await writeSystemMessage(booking.id, `${reason}. ${refund.refunded > 0 ? `Refund of Rs. ${refund.refunded.toFixed(2)} issued.` : "No refund is due."}`);
    await notifyCancellation(booking, quote, refund, studioPaid);
    return { status, refund: refund.refunded };
  }

  /** What ContCave can still refund on a V2 booking, newest payment first, and whether that refund is a credit note (the payment is invoiced). */
  static async refundQuote(reservationId: string) {
    const booking = await loadBooking(reservationId);
    if (!isV2(booking)) return { refundable: 0, manualRefund: false, blockedReason: "Refunds here are only for bookings on the new invoicing flow." };
    try {
      const payments = await refundablePayments(reservationId);
      const refundable = round2(payments.reduce((sum, payment) => sum + payment.refundable, 0));
      return { refundable, manualRefund: payments.some((payment) => payment.manual), blockedReason: refundable > 0 ? null : "Nothing is left to refund on this booking." };
    } catch (error) {
      if (error instanceof UserFacingError) return { refundable: 0, manualRefund: false, blockedReason: error.message };
      throw error;
    }
  }

  /**
   * Finishes cancellation refunds that only partly went through (Cashfree refused or hadn't confirmed one payment's
   * refund), under the cancellation's own refund key so nothing is refunded twice: a pending refund is reconciled first,
   * and a payment whose refund failed is retried under a fresh refund id. Cancellations still being made (cancelled in
   * the last `CANCELLATION_SETTLE_MS`) are left to the request making them. The booking's payouts wait until then
   * (`PayoutService`). Run by the invoice-retry sweep.
   */
  static async finishCancellationRefunds(limit = 50, now = new Date()) {
    const bookings = await prisma.reservation.findMany({
      where: { cancellationRefundDue: { gt: 0 }, cancelledAt: { not: null, lte: cancellationSettledBefore(now) } },
      select: { id: true, cancelledAt: true, cancellationRefundDue: true },
      orderBy: { cancelledAt: "asc" },
      take: limit,
    });
    const results: Array<{ id: string; ok: boolean; error?: string }> = [];
    for (const booking of bookings) {
      const refundKey = cancellationRefundKey(booking.id, booking.cancelledAt!);
      try {
        const earlier = await prisma.paymentRefund.findFirst({ where: { reservationId: booking.id, refundKey }, select: { note: true } });
        await RefundService.refund({ reservationId: booking.id, amount: booking.cancellationRefundDue!, note: earlier?.note ?? "Booking cancelled", refundKey });
        await prisma.reservation.update({ where: { id: booking.id }, data: { cancellationRefundDue: null } });
        results.push({ id: booking.id, ok: true });
      } catch (error) {
        console.error("[CancellationService] Cancellation refund still incomplete", { reservationId: booking.id, error });
        results.push({ id: booking.id, ok: false, error: error instanceof Error ? error.message : String(error) });
      }
    }
    return results;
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
    if (!isV2(booking)) throw new UserFacingError("Refunds here are only for bookings on the new invoicing flow.");
    const refund = await RefundService.refund({
      reservationId: booking.id,
      amount: params.amount,
      note: params.reason,
      refundKey: goodwillRefundKey(params.idempotencyKey),
      transactionIds: params.transactionIds,
      manual: params.manualRefund ? { ...params.manualRefund, recordedById: params.actorId } : undefined,
    });

    await auditService.log({
      userId: params.actorId,
      action: "BOOKING_REFUNDED",
      resource: "Reservation",
      resourceId: booking.id,
      metadata: { amount: refund.refunded, reason: params.reason },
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
      creditNotes: refund.creditNotes.length,
      vouchers: refund.vouchers.length,
      creditNoteIds: refund.creditNotes.map((creditNote) => creditNote.id),
      refundVoucherIds: refund.vouchers.map(({ voucher }) => voucher.id),
    };
  }
}
