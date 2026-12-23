import type { TransactionPurpose } from "@prisma/client";

import { roundMoney as round2 } from "@/lib/money";
import { transactionPayoutBreakdown } from "@/lib/payout/breakdown";
import { STANDARD_COMMISSION } from "@/lib/payout/commission";
import { amountBeforeGst } from "@/lib/pricing";

export type FyGrossTransaction = {
  id: string;
  createdAt: Date;
  amount: number;
  baseAmountBeforeGst: number | null;
  purpose: TransactionPurpose;
  metadata: unknown;
  gstOwnedBy?: string | null;
  /** A pre-V2 payment: the software took nothing from it, its TDS was handled by hand, so it is never caught up on. */
  legacy?: boolean;
};

/** What a payment adds to its seller's year: the booking value before GST for a GST studio, the studio's share of it for a non-GST one. */
function sellerValue(txn: FyGrossTransaction) {
  const breakdown = transactionPayoutBreakdown(txn.metadata);
  if (breakdown?.studioAmount != null) return breakdown.studioAmount;
  const bookingValue = txn.baseAmountBeforeGst ?? amountBeforeGst(txn.amount);
  return round2(txn.gstOwnedBy === "ARKANET" ? bookingValue * (1 - STANDARD_COMMISSION.pct) : bookingValue);
}

/** Damage charges make good a loss; they are not a supply, so they never count as booking value. */
export function isDamageCharge(txn: Pick<FyGrossTransaction, "purpose" | "metadata">) {
  return txn.purpose === "ADDITIONAL_CHARGE" && (txn.metadata as { type?: unknown } | null)?.type === "DAMAGE";
}

const paidBefore = (txn: FyGrossTransaction, current: Pick<FyGrossTransaction, "id" | "createdAt">) =>
  txn.createdAt.getTime() < current.createdAt.getTime()
  || (txn.createdAt.getTime() === current.createdAt.getTime() && txn.id < current.id);

export type FyTdsPosition = { gross: number; untaxed: number };

/**
 * One seller's financial year as `current` sees it. `gross`: its value (`sellerValue`) paid earlier than it, so the
 * result is the same whenever a payout is recomputed. `untaxed`: how much of that has borne no TDS on any other payment,
 * less than zero when two payouts worked out together both took it, which the next payout gives back.
 */
export function fyTdsPosition(rows: FyGrossTransaction[], current: Pick<FyGrossTransaction, "id" | "createdAt">): FyTdsPosition {
  let gross = 0;
  let untaxed = 0;
  for (const txn of rows) {
    if (txn.id === current.id || isDamageCharge(txn)) continue;
    const value = sellerValue(txn);
    const taxed = txn.legacy ? value : transactionPayoutBreakdown(txn.metadata)?.tdsBase ?? 0;
    if (paidBefore(txn, current)) {
      gross += value;
      untaxed += value - taxed;
    } else {
      untaxed -= Math.max(0, taxed - value);
    }
  }
  return { gross: round2(gross), untaxed: round2(untaxed) };
}
