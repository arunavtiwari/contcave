import type { TransactionPurpose } from "@prisma/client";

import { roundMoney as round2 } from "@/lib/money";
import { transactionPayoutBreakdown } from "@/lib/payout/breakdown";
import { amountBeforeGst } from "@/lib/pricing";

export type FyGrossTransaction = {
  id: string;
  createdAt: Date;
  amount: number;
  baseAmountBeforeGst: number | null;
  purpose: TransactionPurpose;
  metadata: unknown;
};

/** Damage charges make good a loss; they are not a supply, so they never count as booking value. */
export function isDamageCharge(txn: Pick<FyGrossTransaction, "purpose" | "metadata">) {
  return txn.purpose === "ADDITIONAL_CHARGE" && (txn.metadata as { type?: unknown } | null)?.type === "DAMAGE";
}

const paidBefore = (txn: FyGrossTransaction, current: Pick<FyGrossTransaction, "id" | "createdAt">) =>
  txn.createdAt.getTime() < current.createdAt.getTime()
  || (txn.createdAt.getTime() === current.createdAt.getTime() && txn.id < current.id);

export type FyTdsPosition = { gross: number; untaxed: number };

/**
 * One seller's financial year as `current` sees it. `gross`: booking value (before GST) paid earlier than it, so the
 * result is the same whenever a payout is recomputed. `untaxed`: how much of that has borne no TDS on any other payment,
 * less than zero when two payouts worked out together both took it, which the next payout gives back.
 */
export function fyTdsPosition(rows: FyGrossTransaction[], current: Pick<FyGrossTransaction, "id" | "createdAt">): FyTdsPosition {
  let gross = 0;
  let untaxed = 0;
  for (const txn of rows) {
    if (txn.id === current.id || isDamageCharge(txn)) continue;
    const value = round2(txn.baseAmountBeforeGst ?? amountBeforeGst(txn.amount));
    const taxed = transactionPayoutBreakdown(txn.metadata)?.tdsBase ?? 0;
    if (paidBefore(txn, current)) {
      gross += value;
      untaxed += value - taxed;
    } else {
      untaxed -= Math.max(0, taxed - value);
    }
  }
  return { gross: round2(gross), untaxed: round2(untaxed) };
}
