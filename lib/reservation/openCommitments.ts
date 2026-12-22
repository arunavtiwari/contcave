import "server-only";

import type { Prisma } from "@prisma/client";

import { UserFacingError } from "@/lib/errors";
import prisma from "@/lib/prismadb";
import { refundsRefusedWhere } from "@/lib/refund/records";
import { bookingsWithUnfinishedRefunds } from "@/lib/refund/unfinished";

import { ACTIVE_RESERVATION_STATUSES } from "./status";

export type OpenCommitments = { bookings: number; refunds: number; payouts: number };

const counted = (count: number, one: string, many: string) => (count > 0 ? [`${count} ${count === 1 ? one : many}`] : []);

/** What has to be settled before `goal` ("deactivate your account"), or null when nothing is left. */
export function openCommitmentsMessage(goal: string, open: OpenCommitments): string | null {
  const waiting = [
    ...counted(open.bookings, "open booking", "open bookings"),
    ...counted(open.refunds, "refund in progress", "refunds in progress"),
    ...counted(open.payouts, "payout still to be sent", "payouts still to be sent"),
  ];
  if (waiting.length === 0) return null;
  const list = waiting.length === 1 ? waiting[0] : `${waiting.slice(0, -1).join(", ")} and ${waiting[waiting.length - 1]}`;
  const next = open.bookings > 0
    ? "Complete or cancel the bookings first, then try again."
    : "Try again once this is settled.";
  return `You can't ${goal} yet: there ${waiting.length === 1 && waiting[0].startsWith("1 ") ? "is" : "are"} ${list}. ${next}`;
}

async function findOpenCommitments(booked: Prisma.ReservationWhereInput, listingIds: string[], userId?: string): Promise<OpenCommitments> {
  const [unfinished, refused] = await Promise.all([
    bookingsWithUnfinishedRefunds(),
    prisma.paymentRefund.findMany({ where: refundsRefusedWhere, select: { reservationId: true } }),
  ]);
  const refunding = [...new Set([...unfinished, ...refused.map((refund) => refund.reservationId)])];
  const [bookings, refunds, unbookedRefunds, payouts] = await Promise.all([
    prisma.reservation.count({ where: { AND: [booked, { status: { in: ACTIVE_RESERVATION_STATUSES }, markedForDeletion: { not: true } }] } }),
    prisma.reservation.count({ where: { AND: [booked, { OR: [{ id: { in: refunding } }, { cancellationOpenedAt: { not: null } }] }] } }),
    userId ? prisma.transaction.count({ where: { userId, status: "REFUNDED", pendingRefundId: { not: null } } }) : 0,
    prisma.transaction.count({
      where: {
        listingId: { in: listingIds },
        status: "SUCCESS",
        payoutDueAt: { not: null },
        OR: [{ payoutSplitAt: null }, { payoutSplitAt: { isSet: false } }],
      },
    }),
  ]);
  return { bookings, refunds: refunds + unbookedRefunds, payouts };
}

function assertSettled(goal: string, open: OpenCommitments) {
  const message = openCommitmentsMessage(goal, open);
  if (message) throw new UserFacingError(message, 409);
}

/** Guests with an open booking were sent the studio's address, so it can't move under them. */
export async function assertNoOpenBookings(listingId: string) {
  const open = await prisma.reservation.count({ where: { listingId, status: { in: ACTIVE_RESERVATION_STATUSES }, markedForDeletion: { not: true } } });
  if (open > 0) {
    throw new UserFacingError("You can't change the address while guests have open bookings here. Contact ContCave support if the studio is moving.", 409);
  }
}

/** A studio can't be removed while guests are booked into it, or money for its bookings is still moving. */
export async function assertStudioSettled(listingId: string) {
  assertSettled("remove this property", await findOpenCommitments({ listingId }, [listingId]));
}

/** An account can't be deactivated while it has bookings as a guest or a host, or money for them is still moving. */
export async function assertAccountSettled(userId: string) {
  const listingIds = (await prisma.listing.findMany({ where: { userId }, select: { id: true } })).map((listing) => listing.id);
  assertSettled("deactivate your account", await findOpenCommitments({ OR: [{ userId }, { listingId: { in: listingIds } }] }, listingIds, userId));
}
