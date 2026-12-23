import "server-only";

import type { InvoiceFlow, Prisma, SellerType } from "@prisma/client";

import { metadataObject } from "@/lib/db/json";
import { financialYearRange, getFinancialYear } from "@/lib/invoice/financialYear";
import { isV2 } from "@/lib/invoice/flow";
import { ownerTaxPan, ownerTaxPanSelect } from "@/lib/payment-details";
import { computePayoutBreakdown, panFromGstin, principalBreakdown, tookNoPanTds, transactionPayoutBreakdown } from "@/lib/payout/breakdown";
import { commissionForBooking, type CommissionRule, keptValues, STANDARD_COMMISSION } from "@/lib/payout/commission";
import { payoutDueAfterCompletion } from "@/lib/payout/dueDate";
import { type FyGrossTransaction, fyTdsPosition, isDamageCharge } from "@/lib/payout/fyGross";
import { legacyPayoutFields, payoutGstOwner, type RecordedPayout, v2PayoutFields } from "@/lib/payout/ownerPayout";
import type { GstOwner } from "@/lib/payout/utils";

type Db = Prisma.TransactionClient;

export type PayoutReservation = {
  invoiceFlow: InvoiceFlow | null;
  sellerType: SellerType | null;
  sellerGstin: string | null;
  listing: { userId: string; propertyStateCode: string | null };
};

export type PayoutTransaction = FyGrossTransaction & RecordedPayout & { refundedAmount: number | null };

export const payoutTransactionSelect = {
  id: true,
  createdAt: true,
  amount: true,
  baseAmountBeforeGst: true,
  purpose: true,
  metadata: true,
  gstOwnedBy: true,
  payoutAmountToOwner: true,
  refundedAmount: true,
} as const satisfies Prisma.TransactionSelect;

/** The payments a finished booking pays the studio for. An extension paid after it was closed is refunded, never paid out. */
export const bookingPayoutWhere = {
  status: "SUCCESS",
  OR: [{ purpose: "BASE_BOOKING" }, { purpose: "EXTENSION", extensionRequest: { is: { status: "PAID" } } }],
} satisfies Prisma.TransactionWhereInput;

const fyGrossSelect = {
  id: true,
  createdAt: true,
  amount: true,
  baseAmountBeforeGst: true,
  purpose: true,
  metadata: true,
  gstOwnedBy: true,
  reservation: { select: { invoiceFlow: true } },
} as const satisfies Prisma.TransactionSelect;

/**
 * Value through ContCave earlier in the financial year for one PAN, and how much of it has borne no TDS: V2 payments
 * stamped with it, plus this owner's payments from before the PAN was recorded. Pre-V2 bookings count towards the yearly
 * limit only: their TDS was taken by hand. A payment not yet recorded passes an empty id.
 */
export async function panFyTdsPosition(db: Db, pan: string, ownerId: string, current: Pick<FyGrossTransaction, "id" | "createdAt">) {
  const rows = await db.transaction.findMany({
    where: {
      status: "SUCCESS",
      purpose: { in: ["BASE_BOOKING", "EXTENSION", "ADDITIONAL_CHARGE"] },
      createdAt: financialYearRange(getFinancialYear(current.createdAt)),
      OR: [
        { sellerPan: pan },
        {
          listing: { is: { userId: ownerId } },
          OR: [{ sellerPan: null }, { sellerPan: { isSet: false } }],
        },
      ],
    },
    select: fyGrossSelect,
  });
  return fyTdsPosition(rows.map(({ reservation, ...row }) => ({ ...row, legacy: reservation !== null && !isV2(reservation) })), current);
}

/**
 * The one payout calculation for an online payment. V2 bookings sold by a GST studio pay the
 * net of commission, GST on commission, TCS and TDS (the same breakdown as offline
 * bookings) and store that breakdown on the transaction. V2 damage charges are compensation, not a supply:
 * the studio gets all of it with no commission, TCS or TDS. A non-GST studio on a V2 booking is paid its share less TDS on
 * it, under its owner's PAN; legacy bookings keep the 88% share. Refunded money is never paid out: commission follows `commission` (12% of what the
 * customer kept, or 20% of the whole booking for partial cancellations and no-shows). V2 bookings use the seller stamped at the first payment, never the
 * owner's current GST profile.
 */
export type TransactionPayoutFields = {
  payoutAmountToOwner: number;
  payoutPercentToOwner: number;
  gstOwnedBy: string;
  baseAmountBeforeGst: number;
  sellerPan?: string | null;
  metadata?: Prisma.InputJsonValue;
};

export async function transactionPayoutFields(db: Db, params: {
  reservation: PayoutReservation;
  transaction: PayoutTransaction;
  legacyGstOwner: () => GstOwner;
  commission?: CommissionRule;
}): Promise<TransactionPayoutFields> {
  const { reservation, transaction } = params;
  if (!isV2(reservation)) return legacyPayoutFields(params.legacyGstOwner(), transaction, params.commission);
  const sellerType = reservation.sellerType ?? params.legacyGstOwner();
  if (isDamageCharge(transaction)) {
    return { payoutAmountToOwner: transaction.amount, payoutPercentToOwner: 100, gstOwnedBy: sellerType, baseAmountBeforeGst: transaction.amount };
  }
  const commission = params.commission ?? STANDARD_COMMISSION;
  const values = keptValues(transaction, commission);
  const { userId: ownerId, propertyStateCode } = reservation.listing;
  if (sellerType === "STUDIO" && !reservation.sellerGstin) throw new Error("V2 GST-studio booking has no recorded seller GSTIN");
  const sellerPan = sellerType === "STUDIO"
    ? panFromGstin(reservation.sellerGstin)
    : ownerTaxPan(await db.paymentDetails.findUnique({ where: { userId: ownerId }, select: ownerTaxPanSelect }));
  const year = sellerPan ? await panFyTdsPosition(db, sellerPan, ownerId, transaction) : { gross: 0, untaxed: 0 };
  const input = {
    baseValue: values.keptValue,
    collected: values.kept,
    commissionBase: values.commissionBase,
    commissionPct: commission.pct,
    propertyStateCode,
    fyGrossSoFar: year.gross,
    fyUntaxedSoFar: year.untaxed,
  };
  const breakdown = sellerType === "STUDIO"
    ? computePayoutBreakdown({ ...input, studioGstin: reservation.sellerGstin, capAtCollected: true })
    : principalBreakdown({ ...input, pan: sellerPan });
  return {
    ...v2PayoutFields(breakdown, transaction.amount),
    sellerPan,
    metadata: { ...metadataObject(transaction.metadata), payoutBreakdown: breakdown } as Prisma.InputJsonObject,
  };
}

/**
 * A payout's due date, or none when refunds left the studio nothing to receive (a zero payout is never sent). One used up
 * by TDS on earlier bookings keeps its date, so it is closed on time and its statement shows where the money went.
 */
export const v2PayoutDueAt = (fields: Pick<TransactionPayoutFields, "payoutAmountToOwner" | "metadata">, dueAt: Date | null) =>
  fields.payoutAmountToOwner > 0 || transactionPayoutBreakdown(fields.metadata)?.tdsCatchUp ? dueAt : null;

/**
 * Recomputes a payout that changed since it was recorded, inside the caller's DB transaction: a partly refunded payment
 * from what the customer kept, and one that took the no-PAN TDS rate in case the owner has given its PAN since.
 * Settling a refund and claiming a payout both call it, so a payout is never sent on refunded money. Commission follows
 * the booking's status. Every other payment is left as it is. True when the payout was recomputed.
 */
export async function refreshUnpaidPayout(db: Db, transactionId: string): Promise<boolean> {
  const transaction = await unpaidPayout(db, transactionId);
  if (!transaction || !(transaction.refundedAmount || tookNoPanTds(transactionPayoutBreakdown(transaction.metadata)))) return false;
  await recomputePayout(db, transaction, transaction.payoutDueAt);
  return true;
}

/**
 * A refund counted as made when its booking ended, then the bank refused it: the payout left out the money that never
 * went back, or was never scheduled. Works it out again, due as if the refund had not been tried.
 */
export async function restorePayoutAfterRefusedRefund(db: Db, transactionId: string) {
  const transaction = await unpaidPayout(db, transactionId);
  const booking = transaction?.reservation;
  const endedAt = booking?.status === "COMPLETED" ? booking.completedAt : booking?.status === "NO_SHOW" ? booking.noShowAt : null;
  if (!transaction || !endedAt || (transaction.purpose !== "BASE_BOOKING" && transaction.purpose !== "EXTENSION")) return;
  await recomputePayout(db, transaction, transaction.payoutDueAt ?? payoutDueAfterCompletion(endedAt));
}

async function unpaidPayout(db: Db, transactionId: string) {
  const transaction = await db.transaction.findUnique({
    where: { id: transactionId },
    select: {
      ...payoutTransactionSelect,
      status: true,
      payoutDoneAt: true,
      payoutDueAt: true,
      reservation: {
        select: { status: true, completedAt: true, noShowAt: true, invoiceFlow: true, sellerType: true, sellerGstin: true, listing: { select: { userId: true, propertyStateCode: true } } },
      },
    },
  });
  if (!transaction?.reservation || transaction.status !== "SUCCESS" || transaction.payoutDoneAt) return null;
  return { ...transaction, reservation: transaction.reservation };
}

async function recomputePayout(db: Db, transaction: NonNullable<Awaited<ReturnType<typeof unpaidPayout>>>, dueAt: Date | null) {
  const fields = await transactionPayoutFields(db, {
    reservation: transaction.reservation,
    transaction,
    legacyGstOwner: () => payoutGstOwner(transaction, null),
    commission: commissionForBooking(transaction.reservation),
  });
  await db.transaction.update({ where: { id: transaction.id }, data: { ...fields, payoutDueAt: v2PayoutDueAt(fields, dueAt) } });
}
