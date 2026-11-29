import "server-only";

import type { PaymentDetails, Prisma } from "@prisma/client";

import { decryptOwnerPaymentDetails } from "@/lib/payment-details";
import { calculatePayoutDetails, hasValidGST } from "@/lib/payout/utils";

export function ownerPayoutFields(paymentDetails: PaymentDetails | null | undefined, amount: number) {
    const payout = calculatePayoutDetails(amount, hasValidGST(decryptOwnerPaymentDetails(paymentDetails)));
    return {
        payoutAmountToOwner: payout.payoutToStudio,
        payoutPercentToOwner: payout.payoutPercentOfTotal,
        gstOwnedBy: payout.gstOwnedBy,
        baseAmountBeforeGst: payout.baseAmount,
    } satisfies Prisma.TransactionUncheckedUpdateInput;
}
