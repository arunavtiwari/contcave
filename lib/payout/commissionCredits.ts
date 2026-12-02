import "server-only";

import type { Prisma } from "@prisma/client";

import { roundMoney } from "@/lib/money";

type Db = Prisma.TransactionClient;

export type CommissionCreditValue = { invoiceId: string; amount: number };

export type AppliedCommissionCredits = { credits: CommissionCreditValue[]; total: number; line: { label: string; amount: number } | null };

function appliedCredits(credits: CommissionCreditValue[]): AppliedCommissionCredits {
  const total = roundMoney(credits.reduce((sum, credit) => sum + credit.amount, 0));
  return { credits, total, line: total > 0 ? { label: "Commission credit", amount: total } : null };
}

/** A credit note's paid amount is always the sum of what payouts added of it, so a released or retried payout can't drift it. */
async function syncCreditPaid(db: Db, invoiceId: string) {
  const sum = await db.payoutCommissionCredit.aggregate({ where: { invoiceId }, _sum: { amount: true } });
  await db.invoice.update({ where: { id: invoiceId }, data: { payoutCreditPaid: roundMoney(sum._sum.amount ?? 0) } });
}

/** The commission credits a payment's payout already added, if its payout was claimed before. */
export async function recordedCommissionCredits(db: Db, transactionId: string) {
  return appliedCredits(await db.payoutCommissionCredit.findMany({ where: { transactionId }, select: { invoiceId: true, amount: true }, orderBy: { createdAt: "asc" } }));
}

/**
 * Called inside the payout claim's DB transaction, like `deductRecoveries`: adds the owner commission credit note
 * amounts still owed (`payoutCreditDue` less `payoutCreditPaid`, oldest first) to this payout, never more than `limit`
 * (what the payment's order can still carry), recording one row per credit note and payment; the rest waits for later
 * payouts. Two payouts of one owner both write the credit note, so the database serialises them; a payment that
 * already has credits keeps them.
 */
export async function addCommissionCredits(db: Db, params: { ownerId: string; transactionId: string; limit: number }): Promise<AppliedCommissionCredits> {
  const existing = await recordedCommissionCredits(db, params.transactionId);
  if (existing.credits.length > 0) return existing;
  const owed = await db.invoice.findMany({
    where: { userId: params.ownerId, documentType: "CREDIT_NOTE", recipientType: "OWNER", payoutCreditDue: { gt: 0 } },
    select: { id: true, payoutCreditDue: true, payoutCreditPaid: true },
    orderBy: { createdAt: "asc" },
  });
  const credits: CommissionCreditValue[] = [];
  let available = roundMoney(params.limit);
  for (const creditNote of owed) {
    if (available <= 0) break;
    const amount = roundMoney(Math.min(available, (creditNote.payoutCreditDue ?? 0) - (creditNote.payoutCreditPaid ?? 0)));
    if (amount <= 0) continue;
    await db.payoutCommissionCredit.create({ data: { invoiceId: creditNote.id, transactionId: params.transactionId, amount } });
    await syncCreditPaid(db, creditNote.id);
    credits.push({ invoiceId: creditNote.id, amount });
    available = roundMoney(available - amount);
  }
  return appliedCredits(credits);
}

/** Undoes a payment's commission credits when its payout definitely did not go out. */
export async function releaseCommissionCredits(db: Db, transactionId: string) {
  const { credits } = await recordedCommissionCredits(db, transactionId);
  await db.payoutCommissionCredit.deleteMany({ where: { transactionId } });
  for (const invoiceId of new Set(credits.map((credit) => credit.invoiceId))) {
    await syncCreditPaid(db, invoiceId);
  }
}
