import "server-only";

import prisma from "@/lib/prismadb";

import { getFinancialYear, IST_OFFSET_MS } from "./financialYear";

const FINANCIAL_YEAR_PATTERN = /^(\d{4})-(\d{2})$/;

/** "2026-27" when it names one real financial year. */
export function isFinancialYear(value: string) {
  const match = FINANCIAL_YEAR_PATTERN.exec(value);
  return Boolean(match && (Number(match[1]) + 1) % 100 === Number(match[2]));
}

/** A filing date ("YYYY-MM-DD") as the last instant of that day in IST: a credit note issued that day still counts as in time. */
export function annualReturnFiledAtFromDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999) - IST_OFFSET_MS);
}

/** The IST calendar day of a stored filing instant, as "YYYY-MM-DD". */
export function annualReturnFiledDate(filedAt: Date) {
  return new Date(filedAt.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

type Filing = { gstin: string; financialYear: string; filedAt: Date };

const SAVE_ATTEMPTS = 5;

/** When the supplier with this GSTIN filed its GST annual return for `financialYear`, or null if not recorded (plan 15, correction 1). */
export async function getAnnualReturnFiledAt(gstin: string, financialYear: string): Promise<Date | null> {
  const owners = await prisma.user.findMany({
    where: { gstAnnualReturns: { some: { gstin, financialYear } } },
    select: { gstAnnualReturns: true },
  });
  const dates = owners.flatMap((owner) => owner.gstAnnualReturns)
    .filter((filed) => filed.gstin === gstin && filed.financialYear === financialYear)
    .map((filed) => filed.filedAt.getTime());
  return dates.length > 0 ? new Date(Math.min(...dates)) : null;
}

/**
 * Records (or with null clears) the annual-return date of one of the owner's GSTINs for one financial year, which must be
 * after that year ends. The list is replaced only if nobody changed the owner meanwhile, so concurrent saves never lose one.
 */
export async function setAnnualReturnFiledAt(ownerId: string, gstin: string, financialYear: string, filedAt: Date | null): Promise<Filing[]> {
  if (filedAt && getFinancialYear(filedAt) <= financialYear) throw new Error("The annual return is filed after its financial year ends");
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
    const owner = await prisma.user.findUniqueOrThrow({ where: { id: ownerId }, select: { updatedAt: true, gstAnnualReturns: true } });
    const others = owner.gstAnnualReturns.filter((filed) => filed.gstin !== gstin || filed.financialYear !== financialYear);
    const gstAnnualReturns = (filedAt ? [...others, { gstin, financialYear, filedAt }] : others)
      .sort((a, b) => a.gstin.localeCompare(b.gstin) || a.financialYear.localeCompare(b.financialYear));
    const saved = await prisma.user.updateMany({ where: { id: ownerId, updatedAt: owner.updatedAt }, data: { gstAnnualReturns: { set: gstAnnualReturns } } });
    if (saved.count === 1) return gstAnnualReturns;
  }
  throw new Error("The owner changed while the filing date was being saved. Try again.");
}
