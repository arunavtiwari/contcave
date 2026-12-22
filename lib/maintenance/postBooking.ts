import { isV2 } from "@/lib/invoice/flow";
import { isAutoCompleteDue } from "@/lib/maintenance/autoCompleteDue";
import { PostBookingService } from "@/lib/post-booking/service";
import prisma from "@/lib/prismadb";
import { ReservationService } from "@/lib/reservation/service";
import { parseReservationEndTimeForDate } from "@/lib/reservation/time";
import { DAY_MS } from "@/lib/time";
import { getValidatedBaseUrl } from "@/lib/utils";
import { WhatsappService } from "@/lib/whatsapp/service";

const NUDGE_LOOKBACK_MS = 2 * DAY_MS;

export async function expireExtensionRequests(limit = 200, extensionId?: string) {
  return await PostBookingService.expireExtensionRequests(limit, extensionId);
}

export async function expireAdditionalCharges(limit = 200, chargeId?: string) {
  return await PostBookingService.expireAdditionalCharges(limit, chargeId);
}

/**
 * Completes bookings once they're over, which is what schedules the owner payout, including confirmed bookings nobody
 * checked in (hosts who run everything on WhatsApp). When each is due is `isAutoCompleteDue`. Most recent first, so
 * old legacy bookings left for admin never crowd out ones that are due.
 */
export async function autoCompleteEndedReservations(limit = 200, reservationId?: string) {
  const now = new Date();
  const reservations = await prisma.reservation.findMany({
    where: {
      ...(reservationId ? { id: reservationId } : {}),
      markedForDeletion: false,
      startDate: { lte: now },
      OR: [
        { status: "CHECKED_IN", checkedInAt: { not: null } },
        { status: "CONFIRMED", OR: [{ checkedInAt: null }, { checkedInAt: { isSet: false } }] },
      ],
    },
    select: { id: true, status: true, startDate: true, endTime: true, invoiceFlow: true },
    orderBy: { startDate: "desc" },
    take: limit,
  });

  const results: Array<{ id: string; status: "completed" | "skipped" | "failed"; error?: string }> = [];
  for (const reservation of reservations) {
    const due = isAutoCompleteDue({
      endAt: parseReservationEndTimeForDate(reservation.startDate, reservation.endTime),
      checkedIn: reservation.status === "CHECKED_IN",
      v2: isV2(reservation),
    }, now);
    if (!due) {
      results.push({ id: reservation.id, status: "skipped" });
      continue;
    }

    try {
      await ReservationService.complete(reservation.id, "__system__", { system: true });
      results.push({ id: reservation.id, status: "completed" });
    } catch (error) {
      results.push({
        id: reservation.id,
        status: "failed",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return results;
}

export async function sendExtensionNudges(limit = 200) {
  const now = new Date();
  const reservations = await prisma.reservation.findMany({
    where: {
      status: "CHECKED_IN",
      checkedInAt: { not: null },
      AND: [
        { OR: [{ extensionNudgeSentAt: null }, { extensionNudgeSentAt: { isSet: false } }] },
      ],
      markedForDeletion: false,
      startDate: { gte: new Date(now.getTime() - NUDGE_LOOKBACK_MS) },
    },
    select: {
      id: true,
      startDate: true,
      endTime: true,
      user: { select: { name: true } },
      listing: { select: { user: { select: { name: true, phone: true } } } },
    },
    orderBy: { startDate: "asc" },
    take: limit,
  });

  const results: Array<{ id: string; status: "sent" | "skipped" | "failed"; error?: string }> = [];
  for (const reservation of reservations) {
    const endAt = parseReservationEndTimeForDate(reservation.startDate, reservation.endTime);
    if (!endAt) {
      results.push({ id: reservation.id, status: "skipped" });
      continue;
    }

    const msUntilEnd = endAt.getTime() - now.getTime();
    if (msUntilEnd < 0 || msUntilEnd > 10 * 60 * 1000) {
      results.push({ id: reservation.id, status: "skipped" });
      continue;
    }

    try {
      if (!reservation.listing.user.phone) {
        await prisma.reservation.update({
          where: { id: reservation.id },
          data: { extensionNudgeSentAt: new Date() },
        });
        results.push({ id: reservation.id, status: "skipped" });
        continue;
      }

      await WhatsappService.sendExtensionNudgeHost(reservation.listing.user.phone, {
        hostName: reservation.listing.user.name || "Host",
        customerName: reservation.user.name || "Customer",
        endTime: reservation.endTime,
        bookingUrl: `${getValidatedBaseUrl()}/dashboard/reservations`,
        idempotencyKey: `extension_nudge_${reservation.id}_${reservation.endTime}`,
      });
      await prisma.reservation.update({
        where: { id: reservation.id },
        data: { extensionNudgeSentAt: new Date() },
      });
      results.push({ id: reservation.id, status: "sent" });
    } catch (error) {
      results.push({
        id: reservation.id,
        status: "failed",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return results;
}
