import type { Prisma } from "@prisma/client";
import { addDays } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";

import prisma from "@/lib/prismadb";
import { WhatsappService } from "@/lib/whatsapp/service";

type ReminderResult = { id: string; status: "sent" | "skipped" | "failed"; error?: string };

const REMINDER_DUE = { status: "CONFIRMED", reminderSent: false, markedForDeletion: false } satisfies Prisma.ReservationWhereInput;
const REMINDER_SELECT = {
    id: true,
    startTime: true,
    endTime: true,
    user: { select: { name: true, phone: true } },
    listing: { select: { title: true } },
} satisfies Prisma.ReservationSelect;

type ReminderReservation = Prisma.ReservationGetPayload<{ select: typeof REMINDER_SELECT }>;

async function sendReminder({ id, startTime, endTime, user, listing }: ReminderReservation): Promise<ReminderResult> {
    if (!user?.phone) return { id, status: "skipped" };

    await WhatsappService.sendBookingReminderCustomer(user.phone, {
        customerName: user.name || "Customer",
        listingTitle: listing.title,
        startTime: endTime ? `${startTime} to ${endTime}` : startTime,
        idempotencyKey: `reminder_${id}`,
    });
    await prisma.reservation.updateMany({ where: { id, reminderSent: false }, data: { reminderSent: true } });
    return { id, status: "sent" };
}

export async function sendBookingReminderForReservation(reservationId: string): Promise<ReminderResult> {
    const reservation = await prisma.reservation.findFirst({ where: { id: reservationId, ...REMINDER_DUE }, select: REMINDER_SELECT });
    return reservation ? await sendReminder(reservation) : { id: reservationId, status: "skipped" };
}

export async function sendBookingReminders(): Promise<ReminderResult[]> {
    const tomorrow = formatInTimeZone(addDays(new Date(), 1), "Asia/Kolkata", "yyyy-MM-dd");
    const reservations = await prisma.reservation.findMany({
        where: {
            ...REMINDER_DUE,
            startDate: { gte: new Date(`${tomorrow}T00:00:00.000Z`), lte: new Date(`${tomorrow}T23:59:59.999Z`) },
            Transaction: { some: { status: "SUCCESS" } },
        },
        select: REMINDER_SELECT,
    });

    const results: ReminderResult[] = [];
    for (const reservation of reservations) {
        results.push(await sendReminder(reservation).catch((error: unknown) => ({
            id: reservation.id,
            status: "failed" as const,
            error: error instanceof Error ? error.message : "WhatsApp failed",
        })));
    }
    return results;
}
