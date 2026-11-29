import "server-only";

import type { Prisma } from "@prisma/client";

import type { OwnerGstProfile } from "@/lib/payment-details";
import { calculatePayoutDetails, hasValidGST } from "@/lib/payout/utils";

export function ownerPayoutFields(gstProfile: OwnerGstProfile | null, amount: number) {
    const payout = calculatePayoutDetails(amount, hasValidGST(gstProfile));
    return {
        payoutAmountToOwner: payout.payoutToStudio,
        payoutPercentToOwner: payout.payoutPercentOfTotal,
        gstOwnedBy: payout.gstOwnedBy,
        baseAmountBeforeGst: payout.baseAmount,
    } satisfies Prisma.TransactionUncheckedUpdateInput;
}
