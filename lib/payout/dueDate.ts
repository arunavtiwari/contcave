import { IST_OFFSET_MS } from "@/lib/invoice/financialYear";

const PAYOUT_BUSINESS_DAYS = 2;

const isBusinessDay = (day: Date) => day.getUTCDay() !== 0 && day.getUTCDay() !== 6;

/** Host terms 12.3: payouts are due T+2 business days (Mon–Fri, IST) after the booking completes, from the start of that IST day. */
export function payoutDueAfterCompletion(completedAt: Date): Date {
  const ist = new Date(completedAt.getTime() + IST_OFFSET_MS);
  const day = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
  let businessDays = 0;
  while (businessDays < PAYOUT_BUSINESS_DAYS) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (isBusinessDay(day)) businessDays += 1;
  }
  return new Date(day.getTime() - IST_OFFSET_MS);
}
