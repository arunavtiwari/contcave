import type { Prisma } from "@prisma/client";

/** Refunds that went through but whose refund voucher or credit note isn't generated yet: the admin Failures list and the retry sweep. */
export const refundsMissingDocumentsWhere: Prisma.PaymentRefundWhereInput = {
  status: "SUCCEEDED",
  OR: [{ documentedAt: null }, { documentedAt: { isSet: false } }],
};

/** Refunds Cashfree refused after accepting them, which nobody was told about; staff send them again from the Failures list. */
export const refundsRefusedWhere: Prisma.PaymentRefundWhereInput = { status: "FAILED", refusedAt: { not: null } };

/** Refunds sent to Cashfree whose outcome is still unknown (timeout or network failure); the sweep reconciles them. */
export const refundsAwaitingConfirmationWhere: Prisma.PaymentRefundWhereInput = { status: "PENDING", method: "CASHFREE" };

/**
 * Cashfree refund ids are at most 40 characters: the refund key (≤ 15) plus the payment id (24). A retry after a failed
 * try ends the key with `r<attempt>` instead of its last characters, so each try has its own id; `r` never appears in the
 * hex end of a first try's key.
 */
export function refundIdFor(refundKey: string, transactionId: string, attempt = 0) {
  if (attempt <= 0) return `${refundKey}_${transactionId}`;
  const suffix = `r${attempt}`;
  return `${refundKey.slice(0, Math.max(0, refundKey.length - suffix.length))}${suffix}_${transactionId}`;
}

/** The try after the latest earlier try of a refund key on one payment, or the first when there is none. */
export const nextRefundAttempt = (earlier: Array<{ attempt: number | null }>) =>
  earlier.length === 0 ? 0 : Math.max(...earlier.map((refund) => refund.attempt ?? 0)) + 1;

/** A credit note's idempotency key: the refunds it documents, in a fixed order, so a retry of the same refunds finds it and other refunds never do. */
export const creditNoteRefundKey = (paymentRefundIds: string[]) => [...paymentRefundIds].sort().join("+");

/** Refunds documented by one credit note; `isNew` when its key isn't stored on them yet. */
export type CreditNoteBatch<T> = { creditNoteKey: string; refunds: T[]; isNew: boolean };

/**
 * Groups refunds documented by credit note: refunds that already have a key (a retry) keep it, so the retry finds the
 * same credit note whichever siblings are undocumented now; the others are grouped by refund key and given a new key
 * from their own ids.
 */
export function creditNoteBatches<T extends { id: string; refundKey: string; creditNoteKey: string | null }>(refunds: T[]): Array<CreditNoteBatch<T>> {
  const batches = new Map<string, CreditNoteBatch<T>>();
  for (const refund of refunds) {
    const groupKey = refund.creditNoteKey ? `key:${refund.creditNoteKey}` : `new:${refund.refundKey}`;
    const batch = batches.get(groupKey) ?? { creditNoteKey: refund.creditNoteKey ?? "", refunds: [], isNew: !refund.creditNoteKey };
    batch.refunds.push(refund);
    batches.set(groupKey, batch);
  }
  return [...batches.values()].map((batch) => (batch.isNew ? { ...batch, creditNoteKey: creditNoteRefundKey(batch.refunds.map((refund) => refund.id)) } : batch));
}

/** A client-generated key (a UUID), made once per refund dialog, so a double submit refunds once. */
export const REFUND_IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

/**
 * What a failed Cashfree refund call means. `rejected`: Cashfree refused it, so no money moved and the claim is undone.
 * `exists`: a refund with this id was already created (a retry). `unknown`: a timeout, network failure or 5xx; the
 * refund may have gone through, so the claim is kept and reconciled against Cashfree.
 */
export function refundCallOutcome(error: unknown): "rejected" | "exists" | "unknown" {
  const message = error instanceof Error ? error.message : String(error);
  if (/already|duplicate|exist/i.test(message)) return "exists";
  const rejected = typeof error === "object" && error !== null && (error as { rejected?: unknown }).rejected === true;
  return rejected ? "rejected" : "unknown";
}

/** How long after it was sent a refund Cashfree has never heard of is treated as never created. */
export const MISSING_REFUND_GRACE_MS = 15 * 60 * 1000;
