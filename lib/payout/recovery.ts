import "server-only";

import prisma from "@/lib/prismadb";

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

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

type RecoveryDeduction = { recoveryId: string; amount: number };

/**
 * Reserves what this payout repays of the owner's outstanding recoveries, oldest first, never more than the payout.
 * Each reservation only applies if nobody changed that recovery meanwhile; `release` undoes them if the payout fails.
 */
export async function reserveRecoveries(ownerId: string, payout: number) {
  const outstanding = await prisma.studioRecovery.findMany({ where: { ownerId }, orderBy: { createdAt: "asc" } });
  const deductions: RecoveryDeduction[] = [];
  let available = round2(payout);
  for (const recovery of outstanding) {
    const amount = round2(Math.min(available, recovery.amount - recovery.recoveredAmount));
    if (amount <= 0) continue;
    const claimed = await prisma.studioRecovery.updateMany({
      where: { id: recovery.id, recoveredAmount: recovery.recoveredAmount },
      data: { recoveredAmount: round2(recovery.recoveredAmount + amount) },
    });
    if (claimed.count !== 1) continue;
    deductions.push({ recoveryId: recovery.id, amount });
    available = round2(available - amount);
    if (available <= 0) break;
  }
  const total = round2(deductions.reduce((sum, deduction) => sum + deduction.amount, 0));
  return {
    deductions,
    total,
    release: async () => {
      for (const deduction of deductions) {
        await prisma.studioRecovery.update({ where: { id: deduction.recoveryId }, data: { recoveredAmount: { decrement: deduction.amount } } });
      }
    },
  };
}
