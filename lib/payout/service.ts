
import type { PayoutClaimMethod, Prisma } from "@prisma/client";
import { formatInTimeZone } from "date-fns-tz";

import { createOrderSplit, isSplitAlreadyDone, isSplitRejected } from "@/lib/cashfree/easySplit";
import { metadataObject } from "@/lib/db/json";
import { sendPayoutProcessedOwner } from "@/lib/email/templates";
import { UserFacingError } from "@/lib/errors";
import { isV2 } from "@/lib/invoice/flow";
import { roundMoney } from "@/lib/money";
import { decryptPaymentDetailsInternal } from "@/lib/payment-details";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { payoutStatementLines, payoutSummaryText, transactionPayoutBreakdown } from "@/lib/payout/breakdown";
import { commissionCreditLimit, ownerShareOf } from "@/lib/payout/commission";
import { addCommissionCredits, type AppliedCommissionCredits, recordedCommissionCredits, releaseCommissionCredits } from "@/lib/payout/commissionCredits";
import { type AppliedRecovery, appliedRecovery, deductRecoveries, recordedRecoveries, recoveryLine, recoveryMetadata, releaseRecoveries } from "@/lib/payout/recovery";
import { refreshUnpaidPayout } from "@/lib/payout/transactionPayout";
import prisma from "@/lib/prismadb";
import { formatReservationDate } from "@/lib/reservation/time";
import { auditService } from "@/lib/security/audit";
import { DAY_MS } from "@/lib/time";
import { withTransientRetry } from "@/lib/transient-retry";
import { WhatsappService } from "@/lib/whatsapp/service";

/** What the owner is owed on a payment before recoveries. */
function payoutAmountOf(txn: { id: string; amount: number; payoutAmountToOwner: number | null; payoutPercentToOwner: number | null }) {
    const payout = txn.payoutAmountToOwner ?? ownerShareOf(txn);
    if (!Number.isFinite(payout) || payout <= 0 || payout > txn.amount) throw new Error(`Invalid payout amount for transaction ${txn.id}`);
    return payout;
}

/** A payment whose refunds left the studio nothing: there is nothing to send, and it is never retried. */
const nothingToPay = (txn: { payoutAmountToOwner: number | null; refundedAmount: number | null; reservation: Parameters<typeof isV2>[0] }) =>
    txn.payoutAmountToOwner === 0 && (isV2(txn.reservation) || Boolean(txn.refundedAmount));

function toErrorMessage(error: unknown) {
    return error instanceof Error ? error.message : String(error);
}

const UNSET = (field: "payoutSplitAt" | "payoutClaimedAt"): Prisma.TransactionWhereInput => ({ OR: [{ [field]: null }, { [field]: { isSet: false } }] });

/** Not paid out and not being paid out: the condition a refund needs to claim a payment (`lib/refund/service.ts`). */
/** Time for an owner to report a bank change they didn't make before money goes to the new account. */
const BANK_CHANGE_HOLD_MS = 3 * DAY_MS;

export const payoutNotClaimedWhere: Prisma.TransactionWhereInput = { AND: [UNSET("payoutSplitAt"), UNSET("payoutClaimedAt")] };

class PayoutClaimLost extends Error {}

/**
 * A claimed payout: the owner's amount before adjustments, the recoveries deducted, the commission credits added and
 * the net sent. `resumed` when an earlier send of this claim may already have reached Cashfree.
 */
type PayoutClaim = { payout: number; recovery: AppliedRecovery; credits: AppliedCommissionCredits; net: number; metadata: Prisma.JsonValue | null; resumed: boolean };

const claimOf = (payout: number, recovery: AppliedRecovery, credits: AppliedCommissionCredits, metadata: Prisma.JsonValue | null, resumed: boolean): PayoutClaim =>
    ({ payout, recovery, credits, net: roundMoney(recovery.net + credits.total), metadata, resumed });

const claimSelect = {
    id: true, status: true, amount: true, metadata: true, refundedAmount: true, payoutAmountToOwner: true, payoutPercentToOwner: true,
    payoutSplitAt: true, payoutClaimedAt: true, payoutClaimNet: true, payoutClaimMethod: true,
    reservation: { select: { cancellationRefundDue: true, cancellationOpenedAt: true, invoiceFlow: true } },
} as const satisfies Prisma.TransactionSelect;

/** `claimPayout`'s answer for a payment refunds left nothing to pay: it is marked done with no split. */
const NOTHING_TO_PAY = "NOTHING_TO_PAY";

/**
 * Claims a payment's payout before any money moves (M1, M2): in one DB transaction it fixes the net
 * amount, deducts the owner's outstanding recoveries, adds any commission credits owed (up to what the order can still
 * carry) and marks the payment claimed, so a refund can't take the same money meanwhile and a crash or retry resumes
 * with the same amount and Cashfree idempotency key. A partly refunded payment's payout is recomputed first, so it
 * is never paid on refunded money; when that leaves a V2 payment nothing, it is marked done with no split (its cleared
 * due date committed) and `NOTHING_TO_PAY` returned. A payment already claimed by the same method is resumed; null when it
 * is paid, refunded, being refunded, waiting for its cancellation refund to finish or claimed by the other method.
 */
async function claimPayout(transactionId: string, ownerId: string, method: PayoutClaimMethod): Promise<PayoutClaim | typeof NOTHING_TO_PAY | null> {
    try {
        return await withTransientRetry(() => prisma.$transaction(async (tx) => {
            let txn = await tx.transaction.findUnique({ where: { id: transactionId }, select: claimSelect });
            if (!txn || txn.status !== "SUCCESS" || txn.payoutSplitAt) return null;
            if (txn.payoutClaimedAt) {
                if (txn.payoutClaimMethod !== method || txn.payoutClaimNet == null) return null;
                const deductions = await recordedRecoveries(tx, transactionId);
                const credits = await recordedCommissionCredits(tx, transactionId);
                const recovered = roundMoney(deductions.reduce((sum, deduction) => sum + deduction.amount, 0));
                const payout = roundMoney(txn.payoutClaimNet + recovered - credits.total);
                return claimOf(payout, appliedRecovery(deductions, payout), credits, txn.metadata, true);
            }
            if (txn.reservation?.cancellationRefundDue || txn.reservation?.cancellationOpenedAt) return null;
            const refunding = await tx.paymentRefund.findFirst({ where: { transactionId, status: "PENDING" }, select: { id: true } });
            if (refunding) return null;
            if (await refreshUnpaidPayout(tx, transactionId)) {
                txn = await tx.transaction.findUniqueOrThrow({ where: { id: transactionId }, select: claimSelect });
            }
            if (nothingToPay(txn)) {
                const done = await tx.transaction.updateMany({
                    where: { id: transactionId, status: "SUCCESS", ...payoutNotClaimedWhere },
                    data: { payoutDoneAt: new Date(), payoutDueAt: null },
                });
                if (done.count !== 1) throw new PayoutClaimLost();
                return NOTHING_TO_PAY;
            }
            const payout = payoutAmountOf(txn);
            const recovery = await deductRecoveries(tx, { ownerId, transactionId, payout });
            const credits = await addCommissionCredits(tx, { ownerId, transactionId, limit: commissionCreditLimit(txn, recovery.net) });
            const claim = claimOf(payout, recovery, credits, txn.metadata, false);
            const claimed = await tx.transaction.updateMany({
                where: { id: transactionId, status: "SUCCESS", ...payoutNotClaimedWhere },
                data: { payoutClaimedAt: new Date(), payoutClaimNet: claim.net, payoutClaimMethod: method },
            });
            if (claimed.count !== 1) throw new PayoutClaimLost();
            return claim;
        }));
    } catch (error) {
        if (error instanceof PayoutClaimLost) return null;
        throw error;
    }
}

/** Gives a claim back when its payout definitely did not go out: the deductions are undone and refunds can claim the payment again. */
async function releasePayoutClaim(transactionId: string) {
    await withTransientRetry(() => prisma.$transaction(async (tx) => {
        await releaseRecoveries(tx, transactionId);
        await releaseCommissionCredits(tx, transactionId);
        await tx.transaction.update({ where: { id: transactionId }, data: { payoutClaimedAt: null, payoutClaimNet: null, payoutClaimMethod: null } });
    }));
}

/** Records the claimed payout as sent and issues its payment voucher when it needs one; false when another run recorded it first. */
async function completePayout(transactionId: string, claim: PayoutClaim, data: Prisma.TransactionUpdateManyMutationInput) {
    const completed = await prisma.transaction.updateMany({
        where: { id: transactionId, payoutClaimedAt: { not: null }, ...UNSET("payoutSplitAt") },
        data: {
            ...data,
            metadata: {
                ...metadataObject(data.metadata ?? claim.metadata),
                ...recoveryMetadata(claim.recovery),
                ...(claim.credits.line ? { commissionCredits: claim.credits.credits, commissionCreditLine: claim.credits.line } : {}),
            },
        },
    });
    if (completed.count !== 1) return false;
    await PaymentVoucherService.sendPayoutVoucherForTransaction(transactionId).catch((error) => {
        console.error("[PayoutService] Payment voucher failed; the invoice-retry job issues it", { transactionId, error: toErrorMessage(error) });
    });
    return true;
}

/** Bookings whose payouts can go out: completed by the host or automatically after the slot ended (with or without a check-in), a no-show, or a V2 cancellation that kept a fee. */
const payoutReadyBookingWhere = {
    OR: [
        { status: "COMPLETED", completedAt: { not: null } },
        { status: "NO_SHOW", noShowAt: { not: null } },
        { status: { in: ["CANCELLED", "PARTIALLY_REFUNDED"] }, cancelledAt: { not: null } },
    ],
} satisfies Prisma.ReservationWhereInput;

/**
 * Sends a claimed payout as a Cashfree split. An "already split" answer means an earlier send went through. A refusal of
 * the first send proves no money moved, so the claim is released; a refusal of a resend may hide an earlier success, so
 * like any other failure it keeps the claim.
 */
async function sendClaimedSplit(transactionId: string, orderId: string, vendorId: string, claim: PayoutClaim) {
    try {
        await createOrderSplit({ orderId, split: [{ vendor_id: vendorId, amount: claim.net }], idempotencyKey: `split-${transactionId}` });
    } catch (error) {
        if (isSplitAlreadyDone(error)) return;
        if (isSplitRejected(error) && !claim.resumed) await releasePayoutClaim(transactionId);
        throw error;
    }
}

export class PayoutService {
    /**
     * Records an owner payout made outside the automatic split (e.g. a manual Cashfree transfer).
     * Setting payoutSplitAt takes the transaction out of processDueSplits for good, so it can't be
     * paid twice even after automatic payouts are switched back on.
     */
    static async markPaidManually(params: { transactionId: string; adminId: string; reference?: string | null; note?: string | null }) {
        const txn = await prisma.transaction.findUnique({
            where: { id: params.transactionId },
            select: {
                id: true, status: true, payoutSplitAt: true, payoutDoneAt: true, payoutClaimMethod: true,
                reservation: { select: { listing: { select: { userId: true } } } },
            },
        });
        if (!txn) throw new UserFacingError("Transaction not found", 404);
        if (txn.status !== "SUCCESS") throw new UserFacingError("Only successful payments can be paid out", 409);
        if (txn.payoutSplitAt || txn.payoutDoneAt) throw new UserFacingError("This payout is already marked as done", 409);
        if (txn.payoutClaimMethod === "SPLIT") throw new UserFacingError("An automatic payout for this payment is in progress", 409);
        const ownerId = txn.reservation?.listing.userId;
        if (!ownerId) throw new UserFacingError("This payment has no booking to pay out", 409);

        const claim = await claimPayout(txn.id, ownerId, "MANUAL");
        if (claim === NOTHING_TO_PAY) throw new UserFacingError("Refunds left nothing to pay out on this payment, so it is marked done", 409);
        if (!claim) throw new UserFacingError("This payout was processed or refunded by someone else just now", 409);

        const paidAt = new Date();
        const manualPayout = {
            paidAt: paidAt.toISOString(),
            markedBy: params.adminId,
            reference: params.reference?.trim() || null,
            note: params.note?.trim() || null,
        };
        const completed = await completePayout(txn.id, claim, {
            payoutSplitAt: paidAt,
            payoutDoneAt: paidAt,
            payoutDueAt: null,
            metadata: { ...metadataObject(claim.metadata), manualPayout },
        });
        if (!completed) throw new UserFacingError("This payout was processed by someone else just now", 409);

        await auditService.log({
            userId: params.adminId,
            action: "PAYOUT_MARKED_PAID_MANUALLY",
            resource: "Transaction",
            resourceId: txn.id,
            metadata: { ...manualPayout, payout: claim.payout, recovery: claim.recovery.total, commissionCredit: claim.credits.total, netPayout: claim.net },
        });
        return { transactionId: txn.id, paidAt: manualPayout.paidAt, payout: claim.payout, recovery: claim.recovery.total, commissionCredit: claim.credits.total, netPayout: claim.net };
    }

    static async processDueSplits(limit = 200): Promise<Array<{ id: string; ok: boolean; error?: string }>> {
        const now = new Date();
        const splitSafeCreatedAt = new Date(now.getTime() - 2 * 60 * 1000);
        const bankJustChanged = await prisma.paymentDetails.findMany({
            where: { bankChangedAt: { gt: new Date(now.getTime() - BANK_CHANGE_HOLD_MS) } },
            select: { userId: true },
        });
        const txns = await prisma.transaction.findMany({
            where: {
                status: "SUCCESS",
                createdAt: { lte: splitSafeCreatedAt },
                reservationId: { not: null },
                reservation: {
                    is: {
                        markedForDeletion: false,
                        ...payoutReadyBookingWhere,
                        listing: { is: { userId: { notIn: bankJustChanged.map((details) => details.userId) } } },
                    },
                },
                cfOrderId: { not: null },
                payoutDueAt: { not: null, lte: now },
                OR: [{ payoutSplitAt: null }, { payoutSplitAt: { isSet: false } }],
            },
            include: {
                reservation: {
                    include: {
                        listing: {
                            include: {
                                user: { include: { paymentDetails: true } },
                            },
                        },
                    },
                },
            },
            take: limit
        });

        const results: Array<{ id: string; ok: boolean; error?: string }> = [];

        for (const txn of txns) {
            try {
                const ownerPaymentDetails = txn.reservation?.listing.user.paymentDetails;
                if (!ownerPaymentDetails) {
                    throw new Error(`Payout details are unavailable for transaction ${txn.id}`);
                }
                const vendorId = decryptPaymentDetailsInternal(ownerPaymentDetails).cashfreeVendorId?.trim();
                if (!vendorId) {
                    throw new Error(`Cashfree vendor is unavailable for transaction ${txn.id}`);
                }

                const owner = txn.reservation!.listing.user;
                const claim = await claimPayout(txn.id, owner.id, "SPLIT");
                if (!claim || claim === NOTHING_TO_PAY) {
                    results.push({ id: txn.id, ok: true });
                    continue;
                }
                if (claim.net > 0) await sendClaimedSplit(txn.id, txn.cfOrderId!, vendorId, claim);
                const completedAt = new Date();
                if (!await completePayout(txn.id, claim, { payoutSplitAt: completedAt, payoutDoneAt: completedAt })) {
                    results.push({ id: txn.id, ok: true });
                    continue;
                }
                const netPayout = claim.net;

                const listingTitle = txn.reservation?.listing.title || "your studio";
                const bookingDate = txn.reservation?.startDate
                    ? formatReservationDate(txn.reservation.startDate)
                    : formatInTimeZone(completedAt, "Asia/Kolkata", "dd MMM yyyy");

                const breakdown = isV2(txn.reservation) ? transactionPayoutBreakdown(claim.metadata) : null;
                const adjustments = [
                    ...(claim.recovery.total ? [recoveryLine(claim.recovery.total)] : []),
                    ...(claim.credits.line ? [claim.credits.line] : []),
                ];
                const deductions = [...(breakdown ? payoutStatementLines(breakdown) : []), ...adjustments];
                const notificationTasks: Array<Promise<unknown>> = [];

                if (owner?.email) {
                    notificationTasks.push(sendPayoutProcessedOwner({
                        toEmail: owner.email,
                        toName: owner.name || "Studio Owner",
                        studioName: listingTitle,
                        bookingId: txn.bookingId,
                        bookingDate,
                        payoutAmount: netPayout,
                        deductions: deductions.length > 0 ? deductions : undefined,
                    }).catch((error) => {
                        console.error("[PayoutService] Payout email notification failed", {
                            txnId: txn.id,
                            error: toErrorMessage(error),
                        });
                    }));
                }

                if (owner?.phone) {
                    notificationTasks.push(WhatsappService.sendPaymentTransferredHost(owner.phone, {
                        hostName: owner.name || "Studio Owner",
                        amount: breakdown && adjustments.length === 0 ? payoutSummaryText(breakdown) : `Rs. ${netPayout.toFixed(2)}`,
                        listingTitle,
                        date: bookingDate,
                        idempotencyKey: `payout_host_${txn.id}`,
                    }).catch((error) => {
                        console.error("[PayoutService] Payout WhatsApp notification failed", {
                            txnId: txn.id,
                            error: toErrorMessage(error),
                        });
                    }));
                }

                if (notificationTasks.length > 0) {
                    await Promise.allSettled(notificationTasks);
                }

                results.push({ id: txn.id, ok: true });
                console.warn(`[PayoutService] Split processed for ${txn.id}`);
            } catch (error) {
                const message = error instanceof Error ? error.message : "Split failed";
                results.push({ id: txn.id, ok: false, error: message });
                console.error(`[PayoutService] Failed split for ${txn.id}:`, error);
            }
        }
        return results;
    }
}
