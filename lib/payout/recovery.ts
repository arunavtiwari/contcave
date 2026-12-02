import "server-only";

import type { Prisma } from "@prisma/client";

import { roundMoney as round2 } from "@/lib/money";
import prisma from "@/lib/prismadb";

type Db = Prisma.TransactionClient;

/**
 * The payout line for a recovered rebooking cost (plan 12.8). No GST is charged on it until the CA answers
 * question 6 (plan section 15); this is the one place to add it.
 */
export function recoveryLine(amount: number) {
  return { label: "Recovery", amount: -amount };
}

export async function recordStudioRecovery(params: { ownerId: string; reservationId: string; amount: number; reason: string; createdById: string }) {
  const existing = await prisma.studioRecovery.findUnique({ where: { reservationId: params.reservationId } });
  return existing ?? await prisma.studioRecovery.create({ data: { ...params, amount: round2(params.amount) } });
}

export type RecoveryDeductionValue = { recoveryId: string; amount: number };

export type AppliedRecovery = { deductions: RecoveryDeductionValue[]; total: number; net: number };

/** A payout's deductions as stored on its transaction metadata (settlement statements read them from there). */
export const recoveryMetadata = (recovery: AppliedRecovery) => (recovery.total ? { recoveryDeductions: recovery.deductions } : {});

/** What a payout of `payout` repays with these deductions, and the net that reaches the owner. */
export function appliedRecovery(deductions: RecoveryDeductionValue[], payout: number): AppliedRecovery {
  const total = round2(deductions.reduce((sum, deduction) => sum + deduction.amount, 0));
  return { deductions, total, net: round2(payout - total) };
}

/** A recovery's recovered amount is always the sum of its deductions, so a released or retried payout can't drift it. */
async function syncRecoveredAmount(db: Db, recoveryId: string) {
  const sum = await db.recoveryDeduction.aggregate({ where: { recoveryId }, _sum: { amount: true } });
  await db.studioRecovery.update({ where: { id: recoveryId }, data: { recoveredAmount: round2(sum._sum.amount ?? 0) } });
}

/** The deductions a payment's payout already made, if its payout was claimed before. */
export async function recordedRecoveries(db: Db, transactionId: string) {
  return await db.recoveryDeduction.findMany({ where: { transactionId }, select: { recoveryId: true, amount: true }, orderBy: { createdAt: "asc" } });
}

/**
 * Called inside the payout claim's DB transaction: repays the owner's outstanding recoveries from this payout, oldest
 * first and never more than the payout, recording one deduction per recovery and payment. Two payouts of one owner
 * both write the recovery, so the database serialises them; a payment that already has deductions keeps them.
 */
export async function deductRecoveries(db: Db, params: { ownerId: string; transactionId: string; payout: number }): Promise<AppliedRecovery> {
  const existing = await recordedRecoveries(db, params.transactionId);
  if (existing.length > 0) return appliedRecovery(existing, params.payout);
  const outstanding = await db.studioRecovery.findMany({ where: { ownerId: params.ownerId }, orderBy: { createdAt: "asc" } });
  const deductions: RecoveryDeductionValue[] = [];
  let available = round2(params.payout);
  for (const recovery of outstanding) {
    if (available <= 0) break;
    const amount = round2(Math.min(available, recovery.amount - recovery.recoveredAmount));
    if (amount <= 0) continue;
    await db.recoveryDeduction.create({ data: { recoveryId: recovery.id, transactionId: params.transactionId, amount } });
    await syncRecoveredAmount(db, recovery.id);
    deductions.push({ recoveryId: recovery.id, amount });
    available = round2(available - amount);
  }
  return appliedRecovery(deductions, params.payout);
}

/** Undoes a payment's deductions when its payout definitely did not go out, inside the claim release's DB transaction. */
export async function releaseRecoveries(db: Db, transactionId: string) {
  const deductions = await recordedRecoveries(db, transactionId);
  await db.recoveryDeduction.deleteMany({ where: { transactionId } });
  for (const recoveryId of new Set(deductions.map((deduction) => deduction.recoveryId))) {
    await syncRecoveredAmount(db, recoveryId);
  }
}
