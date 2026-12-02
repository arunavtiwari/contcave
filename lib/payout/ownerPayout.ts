import "server-only";

import type { Prisma } from "@prisma/client";

import { PLATFORM_COMMISSION_PERCENT } from "@/constants/gst";
import type { OwnerGstProfile } from "@/lib/payment-details";
import type { PayoutBreakdown } from "@/lib/payout/breakdown";
import { type GstOwner, gstOwnerFor } from "@/lib/payout/utils";
import { amountBeforeGst } from "@/lib/pricing";

export type RecordedPayout = { gstOwnedBy: string | null; payoutAmountToOwner: number | null };

const isGstOwner = (value: string | null): value is GstOwner => value === "STUDIO" || value === "ARKANET";

/** GST liability is fixed when the payment is received, so a payment's recorded owner wins; unrecorded payments use the owner's current GST status. */
export function payoutGstOwner(recorded: RecordedPayout | null, gstProfile: OwnerGstProfile | null): GstOwner {
    return recorded && recorded.payoutAmountToOwner != null && isGstOwner(recorded.gstOwnedBy) ? recorded.gstOwnedBy : gstOwnerFor(gstProfile);
}

const percentOf = (part: number, total: number) => Number(((part / total) * 100).toFixed(2));

/** Legacy (pre-V2) bookings only: 88% of the base value, plus the GST when the studio owned it; nothing else is deducted. V2 bookings use `principalPayoutFields` or `gstStudioPayoutFields`. */
export function legacyPayoutFields(gstOwner: GstOwner, amount: number) {
    const baseAmount = amountBeforeGst(amount);
    const studioShareOfBase = baseAmount - baseAmount * (PLATFORM_COMMISSION_PERCENT / 100);
    const payout = gstOwner === "STUDIO" ? studioShareOfBase + (amount - baseAmount) : studioShareOfBase;
    return {
        payoutAmountToOwner: Number(payout.toFixed(2)),
        payoutPercentToOwner: percentOf(payout, amount),
        gstOwnedBy: gstOwner,
        baseAmountBeforeGst: Number(baseAmount.toFixed(2)),
    } satisfies Prisma.TransactionUncheckedUpdateInput;
}

/** V2 non-GST studios: the studio's share of the kept value, nothing deducted (TDS for non-GST studios waits for the CA). */
export function principalPayoutFields(payout: number, keptValue: number, amount: number) {
    return {
        payoutAmountToOwner: payout,
        payoutPercentToOwner: percentOf(payout, amount),
        gstOwnedBy: "ARKANET",
        baseAmountBeforeGst: keptValue,
    } satisfies Prisma.TransactionUncheckedUpdateInput;
}

/** V2 GST-studio payments: the net payout after commission, GST on commission, TCS and TDS. */
export function gstStudioPayoutFields(breakdown: PayoutBreakdown, amount: number) {
    return {
        payoutAmountToOwner: breakdown.payout,
        payoutPercentToOwner: percentOf(breakdown.payout, amount),
        gstOwnedBy: "STUDIO",
        baseAmountBeforeGst: breakdown.baseValue,
    } satisfies Prisma.TransactionUncheckedUpdateInput;
}
