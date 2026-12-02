import type { Prisma } from "@prisma/client";

import { metadataObject } from "@/lib/db/json";
import { payoutGstOwner } from "@/lib/payout/ownerPayout";
import { payoutTransactionSelect, transactionPayoutFields } from "@/lib/payout/transactionPayout";

import { prisma } from "./db";

/**
 * Turns a booking just created through a production path into one paid before the V2 flow was deployed: its flow and
 * seller snapshot are unset, and its payments carry the payout a legacy first payment records (the production legacy
 * calculation, no seller PAN or V2 breakdown). Call it right after creating the booking, before any document or payout step.
 */
export async function asLegacyBooking(reservationId: string) {
  const reservation = await prisma.reservation.update({
    where: { id: reservationId },
    data: {
      invoiceFlow: { unset: true },
      sellerType: { unset: true },
      sellerGstin: { unset: true },
      sellerLegalName: { unset: true },
      sellerStateCode: { unset: true },
      sellerAddress: { unset: true },
    },
    select: {
      invoiceFlow: true,
      sellerType: true,
      sellerGstin: true,
      listing: { select: { userId: true, propertyStateCode: true } },
      Transaction: { where: { status: "SUCCESS" }, select: payoutTransactionSelect },
    },
  });
  for (const transaction of reservation.Transaction) {
    const fields = await transactionPayoutFields(prisma, { reservation, transaction, legacyGstOwner: () => payoutGstOwner(transaction, null) });
    const { payoutBreakdown: _v2Breakdown, ...metadata } = metadataObject(transaction.metadata);
    await prisma.transaction.update({
      where: { id: transaction.id },
      data: { ...fields, sellerPan: { unset: true }, metadata: metadata as Prisma.InputJsonObject },
    });
  }
}
