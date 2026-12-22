import type { InvoiceFlow, ReservationStatus } from "@prisma/client";

import { PLATFORM_COMMISSION_PERCENT } from "@/constants/gst";
import { roundMoney as round2 } from "@/lib/money";
import { amountBeforeGst } from "@/lib/pricing";

/** What ContCave keeps from a payment: a percentage of the value the customer kept paying for, or of the whole booking value. */
export type CommissionRule = { pct: number; on: "kept" | "booked" };

export const STANDARD_COMMISSION: CommissionRule = { pct: PLATFORM_COMMISSION_PERCENT / 100, on: "kept" };

/** Plan section 4: partial cancellations and no-shows keep 20% of the booking value. */
export const CANCELLATION_COMMISSION: CommissionRule = { pct: 0.2, on: "booked" };

const FEE_STATUSES: readonly string[] = ["NO_SHOW", "CANCELLED", "PARTIALLY_REFUNDED"] satisfies ReservationStatus[];

/** No-shows and cancellations that kept a fee pay 20% commission (plan section 4). */
export const isFeeStatus = (status: string) => FEE_STATUSES.includes(status);

/** The commission a booking's payouts pay in this status. */
export const commissionForStatus = (status: ReservationStatus) => (isFeeStatus(status) ? CANCELLATION_COMMISSION : STANDARD_COMMISSION);

/** As `commissionForStatus`, but no-shows on legacy bookings keep the 12% they have always paid. */
export const commissionForBooking = (booking: { status: ReservationStatus; invoiceFlow?: InvoiceFlow | null }) =>
  (booking.status === "NO_SHOW" && booking.invoiceFlow !== "V2" ? STANDARD_COMMISSION : commissionForStatus(booking.status));

/** The owner's share of a payment at its recorded payout percent (88% when none is recorded), to the paisa. */
export const ownerShareOf = (txn: { amount: number; payoutPercentToOwner?: number | null }) => round2(txn.amount * ((txn.payoutPercentToOwner ?? 88) / 100));

/**
 * The amount kept from a payment after refunds (GST included), its value before GST, and the value commission is taken
 * on. Commission never exceeds the kept value, so a large goodwill refund after a no-show leaves the studio nothing
 * rather than a negative payout.
 */
export function keptValues(payment: { amount: number; refundedAmount?: number | null }, rule: CommissionRule) {
  const kept = round2(payment.amount - (payment.refundedAmount ?? 0));
  const keptValue = round2(amountBeforeGst(kept));
  const booked = round2(amountBeforeGst(payment.amount));
  return { kept, keptValue, commissionBase: rule.on === "booked" ? Math.min(booked, round2(keptValue / rule.pct)) : keptValue };
}

/** The commission credits a payout may add: what the order has left after refunds and the payout's own net, never negative. */
export const commissionCreditLimit = (txn: { amount: number; refundedAmount?: number | null }, payoutNet: number) =>
  Math.max(0, round2(txn.amount - (txn.refundedAmount ?? 0) - payoutNet));

/** Non-GST studio: ContCave is the seller and buys the studio's share, the kept value less commission (88%, 30% or 80% of the booking value). */
export function principalPayout(values: ReturnType<typeof keptValues>, rule: CommissionRule) {
  return Math.max(0, round2(values.keptValue - values.commissionBase * rule.pct));
}
