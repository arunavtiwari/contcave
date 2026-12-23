import type { Prisma, ReservationStatus } from "@prisma/client";

import { DAY_MS } from "@/lib/time";

import { parseReservationEndTimeForDate, parseReservationTimeForDate } from "./time";

export const ACTIVE_RESERVATION_STATUSES: ReservationStatus[] = [
  "PENDING_APPROVAL",
  "CONFIRMED",
  "CHECKED_IN",
];

const CANCELLED_RESERVATION_STATUSES: ReservationStatus[] = ["CANCELLED", "PARTIALLY_REFUNDED", "REFUNDED"];

export const isCancelledStatus = (status: ReservationStatus) => CANCELLED_RESERVATION_STATUSES.includes(status);

const PAYOUT_ELIGIBLE_RESERVATION_STATUSES: ReservationStatus[] = [
  "COMPLETED",
  "NO_SHOW",
];

/** V2 cancellations that keep a fee (24–72 hours: 50%; under 24 hours: everything) are invoiced and paid out like a completed booking. */
const FEE_KEEPING_CANCELLATION_STATUSES: ReservationStatus[] = ["CANCELLED", "PARTIALLY_REFUNDED"];

/** Bookings that are over and whose kept payments are invoiced and paid out. A fully refunded booking keeps no successful payment, so its payments never qualify. */
export const settledReservationWhere = {
  OR: [
    { status: { in: PAYOUT_ELIGIBLE_RESERVATION_STATUSES } },
    { status: { in: FEE_KEEPING_CANCELLATION_STATUSES }, cancelledAt: { not: null } },
  ],
} satisfies Prisma.ReservationWhereInput;

export const CHAT_DAYS_AFTER_COMPLETION = 7;

type ChatBookingState = { status: ReservationStatus; completedAt?: Date | string | null; now?: Date };

const chatOpenSince = (now: Date) => new Date(now.getTime() - CHAT_DAYS_AFTER_COMPLETION * DAY_MS);

/** Messages can be sent until the booking is cancelled or a no-show, or for 7 days after it completes. A completed booking without a completion time is closed. */
export function isChatReadOnly({ status, completedAt, now = new Date() }: ChatBookingState) {
  if (status === "COMPLETED") return !completedAt || new Date(completedAt) < chatOpenSince(now);
  return !ACTIVE_RESERVATION_STATUSES.includes(status);
}

/** The query form of `!isChatReadOnly`. */
export const writableChatWhere = (now = new Date()) => ({
  OR: [
    { status: { in: ACTIVE_RESERVATION_STATUSES } },
    { status: "COMPLETED", completedAt: { gte: chatOpenSince(now) } },
  ],
}) satisfies Prisma.ReservationWhereInput;

/** Host and guest can contact each other: the booking is accepted and its chat is not read-only yet. */
export function isChatOpen(booking: ChatBookingState) {
  return booking.status !== "PENDING_APPROVAL" && !isChatReadOnly(booking);
}

export function isInvoiceEligible(params: { status: ReservationStatus; cancelledAt?: Date | null }) {
  return PAYOUT_ELIGIBLE_RESERVATION_STATUSES.includes(params.status)
    || (FEE_KEEPING_CANCELLATION_STATUSES.includes(params.status) && Boolean(params.cancelledAt));
}

export function canCreatePostBookingCharge(params: {
  status: ReservationStatus;
  completedAt?: Date | null;
  now?: Date;
}) {
  if (params.status === "CHECKED_IN") return true;
  if (params.status !== "COMPLETED" || !params.completedAt) return false;
  const now = params.now ?? new Date();
  return now.getTime() - params.completedAt.getTime() <= 24 * 60 * 60 * 1000;
}

const THIRTY_MINUTES_MS = 30 * 60 * 1000;

type SessionTimes = { startDate: Date | string; startTime: string; endTime: string; now?: Date };

function sessionWindow({ startDate, startTime, endTime }: SessionTimes) {
  const date = startDate instanceof Date ? startDate : new Date(startDate);
  return {
    startAt: parseReservationTimeForDate(date, startTime),
    endAt: parseReservationEndTimeForDate(date, endTime),
  };
}

/** The booked slot is over. Hosts who never pressed Check In or No Show lose those buttons from here on. */
export function hasSessionEnded(session: SessionTimes): boolean {
  const { endAt } = sessionWindow(session);
  return Boolean(endAt && (session.now ?? new Date()).getTime() >= endAt.getTime());
}

/**
 * Why a checked-in session can't be extended now, or null. V2 sessions stay checked in for 24 hours after the slot (until
 * the final invoice), but only a slot still running can be extended; legacy sessions keep their window until auto-complete.
 */
export function extensionClosedReason(session: SessionTimes & { v2: boolean }): string | null {
  return session.v2 && hasSessionEnded(session) ? "This session has ended, so it can no longer be extended" : null;
}

/** Check-in is open from 30 minutes before the start until the booked slot ends. */
export function canCheckInNow(session: SessionTimes): boolean {
  const { startAt, endAt } = sessionWindow(session);
  if (!startAt || !endAt) return false;
  const now = (session.now ?? new Date()).getTime();
  return now >= startAt.getTime() - THIRTY_MINUTES_MS && now < endAt.getTime();
}

/** No-show can be marked from 30 minutes after the start until the booked slot ends. */
export function canMarkNoShowNow(session: SessionTimes): boolean {
  const { startAt, endAt } = sessionWindow(session);
  if (!startAt || !endAt) return false;
  const now = (session.now ?? new Date()).getTime();
  return now >= startAt.getTime() + THIRTY_MINUTES_MS && now < endAt.getTime();
}
