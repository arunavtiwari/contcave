import "server-only";

import type { InvoiceFlow, Prisma, SellerType } from "@prisma/client";

import { isV2 } from "@/lib/invoice/flow";
import { computePayoutBreakdown, financialYearStart, panFromGstin, type PayoutBreakdown } from "@/lib/payout/breakdown";
import { type CommissionRule, keptValues, principalPayout, STANDARD_COMMISSION } from "@/lib/payout/commission";
import { fyGrossBefore, type FyGrossTransaction, isDamageCharge } from "@/lib/payout/fyGross";
import { gstStudioPayoutFields, legacyPayoutFields, principalPayoutFields, type RecordedPayout } from "@/lib/payout/ownerPayout";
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

const fyGrossSelect = {
  id: true,
  createdAt: true,
  amount: true,
  baseAmountBeforeGst: true,
  purpose: true,
  metadata: true,
} as const satisfies Prisma.TransactionSelect;

/** Booking value through ContCave earlier in the financial year for one PAN: V2 payments stamped with it, plus this owner's GST-studio payments from before the PAN was recorded. A payment not yet recorded passes an empty id. */
export async function panFyGrossBefore(db: Db, pan: string, ownerId: string, current: Pick<FyGrossTransaction, "id" | "createdAt">) {
  const rows = await db.transaction.findMany({
    where: {
      status: "SUCCESS",
      purpose: { in: ["BASE_BOOKING", "EXTENSION", "ADDITIONAL_CHARGE"] },
      createdAt: { gte: financialYearStart(current.createdAt), lte: current.createdAt },
      OR: [
        { sellerPan: pan },
        {
          gstOwnedBy: "STUDIO",
          listing: { is: { userId: ownerId } },
          OR: [{ sellerPan: null }, { sellerPan: { isSet: false } }],
        },
      ],
    },
    select: fyGrossSelect,
  });
  return fyGrossBefore(rows, current);
}

const metadataObject = (value: unknown): Prisma.JsonObject =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Prisma.JsonObject) : {};

/**
 * The one payout calculation for an online payment. V2 bookings sold by a GST studio pay the
 * net of commission, GST on commission, TCS and TDS (plan section 9, the same breakdown as offline
 * bookings) and store that breakdown on the transaction. V2 damage charges are compensation, not a supply:
 * the studio gets all of it with no commission, TCS or TDS (plan 12.7). Legacy bookings and non-GST
 * studios keep the 88% share. Refunded money is never paid out: commission follows `commission` (12% of what the
 * customer kept, or 20% of the whole booking for partial cancellations and no-shows). V2 bookings use the seller stamped at the first payment, never the
 * owner's current GST profile.
 */
export async function transactionPayoutFields(db: Db, params: {
  reservation: PayoutReservation;
  transaction: PayoutTransaction;
  legacyGstOwner: () => GstOwner;
  commission?: CommissionRule;
}): Promise<Prisma.TransactionUncheckedUpdateInput> {
  const { reservation, transaction } = params;
  if (!isV2(reservation)) return legacyPayoutFields(params.legacyGstOwner(), transaction.amount);
  const sellerType = reservation.sellerType ?? params.legacyGstOwner();
  if (isDamageCharge(transaction)) {
    return { payoutAmountToOwner: transaction.amount, payoutPercentToOwner: 100, gstOwnedBy: sellerType, baseAmountBeforeGst: transaction.amount };
  }
  const commission = params.commission ?? STANDARD_COMMISSION;
  const values = keptValues(transaction, commission);
  if (sellerType !== "STUDIO") return principalPayoutFields(principalPayout(values, commission), values.keptValue, transaction.amount);

  if (!reservation.sellerGstin) throw new Error("V2 GST-studio booking has no recorded seller GSTIN");
  const sellerPan = panFromGstin(reservation.sellerGstin);
  const breakdown: PayoutBreakdown = computePayoutBreakdown({
    baseValue: values.keptValue,
    collected: values.kept,
    commissionBase: values.commissionBase,
    studioGstin: reservation.sellerGstin,
    propertyStateCode: reservation.listing.propertyStateCode,
    fyGrossSoFar: sellerPan ? await panFyGrossBefore(db, sellerPan, reservation.listing.userId, transaction) : 0,
    commissionPct: commission.pct,
  });
  return {
    ...gstStudioPayoutFields(breakdown, transaction.amount),
    sellerPan,
    metadata: { ...metadataObject(transaction.metadata), payoutBreakdown: breakdown },
  };
}
