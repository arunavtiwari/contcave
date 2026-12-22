import { HOUR_MS } from "@/lib/time";

const INSTANT_NOTICE_HOURS = 24;

/** Instant bookings are confirmed at once only with 24 hours' notice; anything sooner needs the host's approval. */
export function confirmsInstantly(instantBooking: boolean | null | undefined, startAt: Date | null, bookedAt = new Date()): boolean {
  return Boolean(instantBooking && startAt && startAt.getTime() - bookedAt.getTime() >= INSTANT_NOTICE_HOURS * HOUR_MS);
}
