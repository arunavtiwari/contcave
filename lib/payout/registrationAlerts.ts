import "server-only";

import type { Prisma } from "@prisma/client";

import { financialYearRange, getFinancialYear } from "@/lib/invoice/financialYear";
import { transactionPayoutBreakdown } from "@/lib/payout/breakdown";
import { isDamageCharge } from "@/lib/payout/fyGross";
import { type OwnerYearPayouts, type RegistrationThresholdAlert, registrationThresholdAlerts } from "@/lib/payout/registrationThreshold";
import { hasValidGST } from "@/lib/payout/utils";
import prisma from "@/lib/prismadb";

/** Bookings and extensions paid out at their recorded amount: never damage, never a stored breakdown, so their metadata isn't read. */
const recordedPayoutWhere: Prisma.TransactionWhereInput = { purpose: { in: ["BASE_BOOKING", "EXTENSION"] }, payoutAmountToOwner: { gt: 0 } };

/** The studio's share of a non-GST payment: the stored breakdown for offline bookings, else the recorded payout. */
function studioShare(txn: { payoutAmountToOwner: number | null; metadata?: unknown }) {
  const breakdown = transactionPayoutBreakdown(txn.metadata);
  return breakdown ? breakdown.studioAmount ?? breakdown.payout : txn.payoutAmountToOwner ?? 0;
}

/**
 * Plan 8, ₹20 lakh alert: non-GST owners (no GSTIN on file now) whose studio share of this financial year's payments, damage
 * excluded, reached 80% of the registration threshold for their studio's state. Owners sharing a PAN add up through its blind index, without decrypting.
 * Only the few payments that may hold a breakdown or be damage (offline bookings, additional charges) are read with their metadata.
 */
export async function getRegistrationThresholdAlerts(financialYear = getFinancialYear(new Date())): Promise<RegistrationThresholdAlert[]> {
  const yearWhere: Prisma.TransactionWhereInput = { status: "SUCCESS", gstOwnedBy: "ARKANET", createdAt: financialYearRange(financialYear), listingId: { not: null } };
  const [recorded, others] = await Promise.all([
    prisma.transaction.findMany({ where: { ...yearWhere, ...recordedPayoutWhere }, select: { listingId: true, payoutAmountToOwner: true } }),
    prisma.transaction.findMany({ where: { ...yearWhere, NOT: recordedPayoutWhere }, select: { listingId: true, purpose: true, metadata: true, payoutAmountToOwner: true } }),
  ]);

  const byListing = new Map<string, number>();
  for (const payment of [...recorded, ...others.filter((payment) => !isDamageCharge(payment))]) {
    if (!payment.listingId) continue;
    byListing.set(payment.listingId, (byListing.get(payment.listingId) ?? 0) + studioShare(payment));
  }
  if (byListing.size === 0) return [];

  const listings = await prisma.listing.findMany({ where: { id: { in: [...byListing.keys()] } }, select: { id: true, userId: true, propertyStateCode: true } });
  const byOwner = new Map<string, { fyPayouts: number; stateCodes: Set<string | null> }>();
  for (const listing of listings) {
    const owner = byOwner.get(listing.userId) ?? { fyPayouts: 0, stateCodes: new Set() };
    owner.fyPayouts += byListing.get(listing.id) ?? 0;
    owner.stateCodes.add(listing.propertyStateCode);
    byOwner.set(listing.userId, owner);
  }
  if (byOwner.size === 0) return [];

  const owners = await prisma.user.findMany({
    where: { id: { in: [...byOwner.keys()] } },
    select: { id: true, name: true, email: true, paymentDetails: { select: { companyName: true, gstin: true, panHash: true } } },
  });
  const nonGstOwners: OwnerYearPayouts[] = owners.filter((owner) => !hasValidGST(owner.paymentDetails)).map((owner) => {
    const totals = byOwner.get(owner.id)!;
    return {
      ownerId: owner.id,
      ownerName: owner.name || owner.email || "Studio owner",
      pan: owner.paymentDetails?.panHash ?? null,
      stateCodes: [...totals.stateCodes],
      fyPayouts: totals.fyPayouts,
    };
  });
  return registrationThresholdAlerts(nonGstOwners);
}
