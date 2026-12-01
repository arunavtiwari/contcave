import { PLATFORM_COMMISSION_PERCENT } from "@/constants/gst";
import { amountBeforeGst } from "@/lib/pricing";

/** What ContCave keeps from a payment: a percentage of the value the customer kept paying for, or of the whole booking value. */
export type CommissionRule = { pct: number; on: "kept" | "booked" };

export const STANDARD_COMMISSION: CommissionRule = { pct: PLATFORM_COMMISSION_PERCENT / 100, on: "kept" };

/** Plan section 4: partial cancellations and no-shows keep 20% of the booking value. */
export const CANCELLATION_COMMISSION: CommissionRule = { pct: 0.2, on: "booked" };

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** The amount kept from a payment after refunds (GST included), its value before GST, and the value commission is taken on. */
export function keptValues(payment: { amount: number; refundedAmount?: number | null }, rule: CommissionRule) {
  const kept = round2(payment.amount - (payment.refundedAmount ?? 0));
  const keptValue = round2(amountBeforeGst(kept));
  return { kept, keptValue, commissionBase: rule.on === "booked" ? round2(amountBeforeGst(payment.amount)) : keptValue };
}

/** Non-GST studio: ContCave is the seller and buys the studio's share, the kept value less commission (88%, 30% or 80% of the booking value). */
export function principalPayout(values: ReturnType<typeof keptValues>, rule: CommissionRule) {
  return round2(values.keptValue - values.commissionBase * rule.pct);
}
