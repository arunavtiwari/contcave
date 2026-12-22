import { createHash } from "node:crypto";

import { UserFacingError } from "@/lib/errors";
import { REFUND_IDEMPOTENCY_KEY_PATTERN } from "@/lib/refund/records";

const shortHash = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 10);

/** A goodwill refund's key, the same for every submit of one refund dialog, short enough for Cashfree refund ids. */
export function goodwillRefundKey(idempotencyKey: string) {
  if (!REFUND_IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) throw new UserFacingError("Reopen the refund dialog and try again.");
  return `rf_gw${shortHash(idempotencyKey)}`;
}

/** How long a cancellation's own request has to finish its refunds before the retry sweep may take over. */
const CANCELLATION_SETTLE_MS = 5 * 60 * 1000;

/** The sweep finishes refunds only of cancellations made before this instant. */
export const cancellationSettledBefore = (now: Date) => new Date(now.getTime() - CANCELLATION_SETTLE_MS);

/**
 * A cancellation refund's key: one per cancellation attempt (the instant the booking was claimed as cancelled), so an
 * attempt Cashfree failed never blocks the next one, while finishing the same attempt reuses its refund ids.
 */
export const cancellationRefundKey = (reservationId: string, cancelledAt: Date) => `rf_cx${shortHash(`${reservationId}:${cancelledAt.toISOString()}`)}`;
