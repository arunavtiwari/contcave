import "server-only";

import type { AdditionalChargeStatus, Prisma } from "@prisma/client";

import prisma from "@/lib/prismadb";

export type AdminDamageClaimRow = {
  id: string;
  bookingId: string;
  studioName: string;
  ownerName: string;
  amount: number;
  note: string | null;
  status: AdditionalChargeStatus;
  rejectedReason: string | null;
  createdAt: string;
  proofUrl: string;
};

/** V2 damage claims: the ones sent with a bill or quote for an admin to approve. */
const damageClaimWhere = { type: "DAMAGE", proofDocumentRef: { not: null } } satisfies Prisma.AdditionalChargeWhereInput;

export const countDamageClaims = () => prisma.additionalCharge.count({ where: damageClaimWhere });

export async function findDamageClaims(skip: number, take: number): Promise<AdminDamageClaimRow[]> {
  const claims = await prisma.additionalCharge.findMany({
    where: damageClaimWhere,
    orderBy: { createdAt: "desc" },
    skip,
    take,
    select: {
      id: true,
      totalAmount: true,
      note: true,
      status: true,
      rejectedReason: true,
      createdAt: true,
      reservation: {
        select: { bookingId: true, listing: { select: { title: true, user: { select: { name: true, email: true } } } } },
      },
    },
  });
  return claims.map((claim) => ({
    id: claim.id,
    bookingId: claim.reservation.bookingId,
    studioName: claim.reservation.listing.title,
    ownerName: claim.reservation.listing.user.name || claim.reservation.listing.user.email || "Owner",
    amount: claim.totalAmount,
    note: claim.note,
    status: claim.status,
    rejectedReason: claim.rejectedReason,
    createdAt: claim.createdAt.toISOString(),
    proofUrl: `/api/documents/damage-proof/${claim.id}`,
  }));
}
