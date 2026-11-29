import "server-only";

import type { Prisma } from "@prisma/client";

import type { OwnerGstProfile } from "@/lib/payment-details";
import { calculatePayoutDetails, type GstOwner, gstOwnerFor } from "@/lib/payout/utils";

export type RecordedPayout = { gstOwnedBy: string | null; payoutAmountToOwner: number | null };

export const recordedPayoutSelect = { gstOwnedBy: true, payoutAmountToOwner: true } as const;

const isGstOwner = (value: string | null): value is GstOwner => value === "STUDIO" || value === "ARKANET";

/** GST liability is fixed when the payment is received, so a payment's recorded owner wins; unrecorded payments use the owner's current GST status. */
export function payoutGstOwner(recorded: RecordedPayout | null, gstProfile: OwnerGstProfile | null): GstOwner {
    return recorded && recorded.payoutAmountToOwner != null && isGstOwner(recorded.gstOwnedBy) ? recorded.gstOwnedBy : gstOwnerFor(gstProfile);
}

export function ownerPayoutFields(gstOwner: GstOwner, amount: number) {
    const payout = calculatePayoutDetails(amount, gstOwner === "STUDIO");
    return {
        payoutAmountToOwner: payout.payoutToStudio,
        payoutPercentToOwner: payout.payoutPercentOfTotal,
        gstOwnedBy: payout.gstOwnedBy,
        baseAmountBeforeGst: payout.baseAmount,
    } satisfies Prisma.TransactionUncheckedUpdateInput;
}
