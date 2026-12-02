import { addHours } from "date-fns";

/**
 * Legacy bookings nobody checked in are only auto-completed if they ended in the last 48 hours, so switching this on
 * never sweeps up old bookings that may already have been settled by hand; those stay for admin.
 */
const UNCHECKED_AUTO_COMPLETE_WINDOW_HOURS = 48;

/** Plan sections 3 and 14: a V2 booking nobody marks complete gets its final invoice 24 hours after the session ends. */
const V2_FINAL_INVOICE_DELAY_HOURS = 24;

/**
 * Whether the auto-complete job completes a booking now. Legacy: checked-in sessions 2 hours after the end (room for
 * extensions), un-checked-in ones right after the end. V2: 24 hours after the end, which issues the final invoice
 * (charges in that window still go on it), and never given up on, since every V2 booking needs one (Rule 47).
 */
export function isAutoCompleteDue(booking: { endAt: Date | null; checkedIn: boolean; v2: boolean }, now: Date): boolean {
  const { endAt, checkedIn, v2 } = booking;
  if (!endAt) return false;
  const tooOld = !v2 && !checkedIn && addHours(endAt, UNCHECKED_AUTO_COMPLETE_WINDOW_HOURS).getTime() < now.getTime();
  return autoCompleteDueAt({ endAt, checkedIn, v2 }).getTime() <= now.getTime() && !tooOld;
}

/** When the auto-complete job is due for a booking ending at `endAt`: the instant its auto-complete job is scheduled for. */
export function autoCompleteDueAt(booking: { endAt: Date; checkedIn: boolean; v2: boolean }): Date {
  if (booking.v2) return addHours(booking.endAt, V2_FINAL_INVOICE_DELAY_HOURS);
  return booking.checkedIn ? addHours(booking.endAt, 2) : booking.endAt;
}
