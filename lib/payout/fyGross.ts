import type { TransactionPurpose } from "@prisma/client";

import { amountBeforeGst } from "@/lib/pricing";

export type FyGrossTransaction = {
  id: string;
  createdAt: Date;
  amount: number;
  baseAmountBeforeGst: number | null;
  purpose: TransactionPurpose;
  metadata: unknown;
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Damage charges make good a loss; they are not a supply, so they never count as booking value. */
export function isDamageCharge(txn: Pick<FyGrossTransaction, "purpose" | "metadata">) {
  return txn.purpose === "ADDITIONAL_CHARGE" && (txn.metadata as { type?: unknown } | null)?.type === "DAMAGE";
}

const paidBefore = (txn: FyGrossTransaction, current: Pick<FyGrossTransaction, "id" | "createdAt">) =>
  txn.createdAt.getTime() < current.createdAt.getTime()
  || (txn.createdAt.getTime() === current.createdAt.getTime() && txn.id < current.id);

/** The seller's booking value (before GST) paid earlier in the financial year than `current`, so the result is the same whenever a payout is recomputed. */
export function fyGrossBefore(rows: FyGrossTransaction[], current: Pick<FyGrossTransaction, "id" | "createdAt">): number {
  return round2(rows
    .filter((txn) => txn.id !== current.id && paidBefore(txn, current) && !isDamageCharge(txn))
    .reduce((sum, txn) => sum + round2(txn.baseAmountBeforeGst ?? amountBeforeGst(txn.amount)), 0));
}
