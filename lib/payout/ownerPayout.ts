import "server-only";

import type { Prisma } from "@prisma/client";

import type { OwnerGstProfile } from "@/lib/payment-details";
import type { PayoutBreakdown } from "@/lib/payout/breakdown";
import { type CommissionRule, STANDARD_COMMISSION } from "@/lib/payout/commission";
import { type GstOwner, gstOwnerFor } from "@/lib/payout/utils";
import { amountBeforeGst } from "@/lib/pricing";

export type RecordedPayout = { gstOwnedBy: string | null; payoutAmountToOwner: number | null };

const isGstOwner = (value: string | null): value is GstOwner => value === "STUDIO" || value === "ARKANET";

/** GST liability is fixed when the payment is received, so a payment's recorded owner wins; unrecorded payments use the owner's current GST status. */
export function payoutGstOwner(recorded: RecordedPayout | null, gstProfile: OwnerGstProfile | null): GstOwner {
    return recorded && recorded.payoutAmountToOwner != null && isGstOwner(recorded.gstOwnedBy) ? recorded.gstOwnedBy : gstOwnerFor(gstProfile);
}

const percentOf = (part: number, total: number) => Number(((part / total) * 100).toFixed(2));

/** Legacy (pre-V2) bookings only: what the customer kept paying for less commission, plus its GST when the studio owned it; nothing else is deducted. V2 bookings use `v2PayoutFields`. */
export function legacyPayoutFields(gstOwner: GstOwner, { amount, refundedAmount }: { amount: number; refundedAmount?: number | null }, commission: CommissionRule = STANDARD_COMMISSION) {
    const kept = amount - (refundedAmount ?? 0);
    const baseAmount = amountBeforeGst(kept);
    const commissionAmount = (commission.on === "booked" ? amountBeforeGst(amount) : baseAmount) * commission.pct;
    const studioShareOfBase = Math.max(0, baseAmount - commissionAmount);
    const payout = gstOwner === "STUDIO" ? studioShareOfBase + (kept - baseAmount) : studioShareOfBase;
    return {
        payoutAmountToOwner: Number(payout.toFixed(2)),
        payoutPercentToOwner: percentOf(payout, amount),
        gstOwnedBy: gstOwner,
        baseAmountBeforeGst: Number(baseAmount.toFixed(2)),
    } satisfies Prisma.TransactionUncheckedUpdateInput;
}

/** V2 payments: the breakdown's net payout, for a GST studio (the seller) or a non-GST one (ContCave is the seller). */
export function v2PayoutFields(breakdown: PayoutBreakdown, amount: number) {
    return {
        payoutAmountToOwner: breakdown.payout,
        payoutPercentToOwner: percentOf(breakdown.payout, amount),
        gstOwnedBy: breakdown.model === "B_PRINCIPAL" ? "ARKANET" : "STUDIO",
        baseAmountBeforeGst: breakdown.baseValue,
    } satisfies Prisma.TransactionUncheckedUpdateInput;
}
