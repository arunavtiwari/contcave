"use server";

import { z } from "zod";

import getCurrentUser from "@/app/actions/getCurrentUser";
import { resolveBookingViewerId } from "@/lib/booking/guestAccess";
import prisma from "@/lib/prismadb";

interface IParams {
  tid: string;
  /** Signed guest-checkout token, for bookings made without logging in. */
  access?: string | null;
}

const transactionReferenceSchema = z.string().trim().min(1).max(200);

export default async function getReservation(params: IParams) {
  const parsed = transactionReferenceSchema.safeParse(params?.tid);
  if (!parsed.success) return null;
  const tid = parsed.data;

  try {
    const sessionUser = await getCurrentUser();
    const viewerId = await resolveBookingViewerId(tid, params?.access, sessionUser?.id);
    if (!viewerId) return null;
    const currentUser = { id: viewerId };

    const reservation = await prisma.reservation.findFirst({
      where: {
        userId: currentUser.id,
        Transaction: {
          some: {
            userId: currentUser.id,
            OR: [
              { cfOrderId: tid },
              { cfTxnRef: tid },
            ],
          },
        },
        markedForDeletion: false,
        AND: [{
          OR: [{ hiddenByGuestAt: null }, { hiddenByGuestAt: { isSet: false } }],
        }],
      },
      select: {
        id: true,
        bookingId: true,
        startDate: true,
        startTime: true,
        endTime: true,
        totalPrice: true,
        status: true,
        listingId: true,
        listing: {
          select: {
            id: true,
            title: true,
            locationValue: true,
            category: true,
            venueTypes: true,
            instantBooking: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    if (!reservation) return null;

    return { ...reservation, startDate: reservation.startDate.toISOString() };
  } catch (error: unknown) {
    throw new Error(error instanceof Error ? error.message : "Failed to fetch reservation");
  }
}
