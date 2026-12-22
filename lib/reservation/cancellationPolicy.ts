import type { InvoiceFlow, ReservationStatus } from "@prisma/client";

import { roundMoney } from "@/lib/money";
import { HOUR_MS } from "@/lib/time";

import { parseReservationTimeForDate } from "./time";

/** Who ends a confirmed booking: the customer (policy refund), the studio (full refund), or ContCave for a misrepresented or inaccessible studio (full refund plus recovery). */
export type CancellationKind = "CUSTOMER" | "STUDIO" | "MISREPRESENTATION";

const FULL_REFUND_HOURS = 72;
const HALF_REFUND_HOURS = 24;
const FREE_CANCELLATION_HOURS = 24;
const FREE_CANCELLATION_NOTICE_HOURS = 48;

const hoursBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / HOUR_MS;

/** A customer who just booked can change their mind for 24 hours after the booking is confirmed, while it starts at least 48 hours later. */
export function inFreeCancellationWindow(confirmedAt: Date, startAt: Date, now: Date): boolean {
  return hoursBetween(confirmedAt, now) <= FREE_CANCELLATION_HOURS && hoursBetween(now, startAt) >= FREE_CANCELLATION_NOTICE_HOURS;
}

/** Share of the paid amount refunded. The customer gets everything back in the free cancellation window or 72+ hours before the start, half from 24 to 72 hours, nothing under 24 hours. */
export function refundShare(kind: CancellationKind, { confirmedAt, startAt }: { confirmedAt: Date; startAt: Date }, now: Date): number {
  if (kind !== "CUSTOMER" || inFreeCancellationWindow(confirmedAt, startAt, now)) return 1;
  const hoursBefore = hoursBetween(now, startAt);
  if (hoursBefore >= FULL_REFUND_HOURS) return 1;
  if (hoursBefore >= HALF_REFUND_HOURS) return 0.5;
  return 0;
}

/** What a customer's own cancellation keeps from an otherwise full refund. Nothing when the studio or ContCave ends the booking, or when half or more is kept already. */
export function cancellationFee(kind: CancellationKind, share: number, paid: number, feePercent: number | null | undefined): number {
  return kind === "CUSTOMER" && share === 1 ? roundMoney(paid * ((feePercent ?? 0) / 100)) : 0;
}

type CancellableBooking = {
  invoiceFlow?: InvoiceFlow | null;
  status: ReservationStatus;
  startDate: Date | string;
  startTime: string;
};

export function bookingStartAt(booking: Pick<CancellableBooking, "startDate" | "startTime">): Date | null {
  return parseReservationTimeForDate(booking.startDate instanceof Date ? booking.startDate : new Date(booking.startDate), booking.startTime);
}

const MISREPRESENTATION_STATUSES: ReservationStatus[] = ["CONFIRMED", "CHECKED_IN", "COMPLETED", "NO_SHOW"];

/**
 * A customer can withdraw a request the studio hasn't approved (full refund). On V2 bookings the customer and the studio
 * can cancel a confirmed booking until it starts, and ContCave can cancel for misrepresentation until it is refunded.
 * Older bookings are cancelled only by ContCave staff.
 */
export function canCancel(booking: CancellableBooking, kind: CancellationKind, { now = new Date(), staff = false }: { now?: Date; staff?: boolean } = {}): boolean {
  if (kind === "CUSTOMER" && booking.status === "PENDING_APPROVAL") return true;
  if (booking.invoiceFlow !== "V2" && !staff) return false;
  if (kind === "MISREPRESENTATION") return MISREPRESENTATION_STATUSES.includes(booking.status);
  const startAt = bookingStartAt(booking);
  return booking.status === "CONFIRMED" && Boolean(startAt && now.getTime() < startAt.getTime());
}

/** The status a cancelled booking ends in by the share of the payment refunded: all of it, part of it, or nothing. */
export function cancelledStatus(share: number): ReservationStatus {
  if (share >= 1) return "REFUNDED";
  return share > 0 ? "PARTIALLY_REFUNDED" : "CANCELLED";
}
