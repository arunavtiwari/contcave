import "server-only";

import type { Prisma } from "@prisma/client";

import prisma from "@/lib/prismadb";

import { refundsMissingDocumentsWhere } from "./records";

/** Bookings with a refund that isn't final and documented yet, or a cancellation that still owes one: their invoice waits for it. */
export async function bookingsWithUnfinishedRefunds(filter: { reservationId?: string; since?: Date } = {}): Promise<string[]> {
  const { reservationId, since } = filter;
  const refundWhere: Prisma.PaymentRefundWhereInput = {
    OR: [{ status: "PENDING" }, refundsMissingDocumentsWhere],
    ...(reservationId ? { reservationId } : {}),
    ...(since ? { createdAt: { gte: since } } : {}),
  };
  const [refunds, bookings] = await Promise.all([
    prisma.paymentRefund.findMany({ where: refundWhere, select: { reservationId: true } }),
    prisma.reservation.findMany({
      where: { cancellationRefundDue: { gt: 0 }, ...(reservationId ? { id: reservationId } : {}), ...(since ? { cancelledAt: { gte: since } } : {}) },
      select: { id: true },
    }),
  ]);
  return [...new Set([...refunds.map((refund) => refund.reservationId), ...bookings.map((booking) => booking.id)])];
}
