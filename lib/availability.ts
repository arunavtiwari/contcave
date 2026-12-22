import { Prisma, PrismaClient } from "@prisma/client";

import {
    addDaysToDateKey,
    checkBookedWindow,
    checkExtensionWindow,
    checkWindow,
    type DayAvailability,
    dayAvailabilityFromRecords,
    type DayEntry,
    isDateKey,
} from "@/lib/booking/dayAvailability";
import { fetchListingCalendarEvents } from "@/lib/calendar/fetchEvents";
import prisma from "@/lib/prismadb";
import { ACTIVE_RESERVATION_STATUSES } from "@/lib/reservation/status";
import { asEndOfDayMinutes, labelToMinutes } from "@/lib/scheduling";

type Db = Prisma.TransactionClient | PrismaClient;

type RawId = string | { $oid?: string };
type RawReservation = {
    listingId?: RawId;
    startDate?: string | { $date?: string };
    startTime?: string;
    endTime?: string;
    setIds?: RawId[];
};

export type ActiveReservation = DayEntry & { listingId: string; date: string; setIds: string[] };

export function parseTimeToMinutes(timeStr: string): number {
    if (!timeStr) return Number.NaN;

    const m12 = timeStr.match(/^\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*$/i);
    if (m12) {
        let h = parseInt(m12[1], 10);
        const min = parseInt(m12[2], 10);
        const period = m12[3].toUpperCase();
        if (h < 1 || h > 12 || min < 0 || min > 59) return Number.NaN;
        if (period === "PM" && h < 12) h += 12;
        if (period === "AM" && h === 12) h = 0;
        return h * 60 + min;
    }

    const m24 = timeStr.match(/^\s*([01]?\d|2[0-3]):([0-5]\d)\s*$/);
    if (m24) {
        return parseInt(m24[1], 10) * 60 + parseInt(m24[2], 10);
    }

    return Number.NaN;
}

const readRawId = (value: RawId | undefined) => (typeof value === "string" ? value : value?.$oid ?? "");

const readRawDateKey = (value: RawReservation["startDate"]) =>
    (typeof value === "string" ? value : value?.$date ?? "").slice(0, 10);

const dayBounds = (date: string) => ({
    start: new Date(`${date}T00:00:00.000Z`),
    end: new Date(`${addDaysToDateKey(date, 1)}T00:00:00.000Z`),
});

export async function findActiveReservations(params: {
    listingIds: string[];
    from: Date;
    to?: Date;
    db?: Db;
    excludeReservationId?: string;
}): Promise<ActiveReservation[]> {
    const { listingIds, from, to, db = prisma, excludeReservationId } = params;
    if (listingIds.length === 0) return [];

    const rows = await db.reservation.findRaw({
        filter: {
            listingId: { $in: listingIds.map((id) => ({ $oid: id })) },
            startDate: { $gte: { $date: from.toISOString() }, ...(to ? { $lt: { $date: to.toISOString() } } : {}) },
            markedForDeletion: false,
            $or: [{ status: { $in: ACTIVE_RESERVATION_STATUSES } }, { status: { $exists: false } }],
            ...(excludeReservationId ? { _id: { $ne: { $oid: excludeReservationId } } } : {}),
        },
        options: { projection: { listingId: 1, startDate: 1, startTime: 1, endTime: 1, setIds: 1 } },
    }) as unknown as RawReservation[];

    return rows.map((row) => ({
        listingId: readRawId(row.listingId),
        date: readRawDateKey(row.startDate),
        startTime: row.startTime ?? "",
        endTime: row.endTime ?? "",
        setIds: (row.setIds ?? []).map(readRawId).filter(Boolean),
    }));
}

type AvailabilityParams = {
    listingIds: string[];
    db?: Db;
    excludeReservationId?: string;
    includeCalendar?: boolean;
    now?: Date;
};

export async function loadDayAvailabilitiesByDate(
    params: AvailabilityParams & { dates: string[] }
): Promise<Map<string, Map<string, DayAvailability>>> {
    const { listingIds, db = prisma, excludeReservationId, includeCalendar = false, now = new Date() } = params;
    const dates = Array.from(new Set(params.dates.filter(isDateKey))).sort();
    const result = new Map(dates.map((date) => [date, new Map<string, DayAvailability>()]));
    if (listingIds.length === 0 || dates.length === 0) return result;

    const from = dayBounds(dates[0]).start;
    const to = dayBounds(dates[dates.length - 1]).end;
    const [listings, sets, dayStatuses, blocks, bookings] = await Promise.all([
        db.listing.findMany({
            where: { id: { in: listingIds } },
            select: { id: true, operationalDays: true, operationalHours: true, minimumBookingHours: true, hasSets: true },
        }),
        db.listingSet.findMany({ where: { listingId: { in: listingIds } }, select: { id: true, listingId: true } }),
        db.dayStatus.findMany({
            where: { listingId: { in: listingIds }, date: { in: dates.map((date) => dayBounds(date).start) } },
            select: { listingId: true, date: true, listingActive: true, startTime: true, endTime: true },
        }),
        db.listingBlock.findMany({
            where: { listingId: { in: listingIds }, date: { gte: from, lt: to } },
            select: { listingId: true, date: true, startTime: true, endTime: true, setIds: true },
        }),
        findActiveReservations({ listingIds, from, to, db, excludeReservationId }),
    ]);

    const byListing = <T extends { listingId: string }>(rows: T[]) => Map.groupBy(rows, (row) => row.listingId);
    const [setsOf, statusesOf, blocksOf, bookingsOf] = [byListing(sets), byListing(dayStatuses), byListing(blocks), byListing(bookings)];
    const calendarEvents = includeCalendar
        ? await Promise.all(listings.map((listing) => fetchListingCalendarEvents(listing.id)))
        : [];

    for (const [date, days] of result) {
        listings.forEach((listing, index) => {
            days.set(listing.id, dayAvailabilityFromRecords({
                date,
                listing: {
                    operationalDays: listing.operationalDays,
                    operationalHours: listing.operationalHours,
                    minimumBookingHours: listing.minimumBookingHours,
                    hasSets: listing.hasSets,
                    setIds: (setsOf.get(listing.id) ?? []).map((set) => set.id),
                },
                dayStatuses: statusesOf.get(listing.id) ?? [],
                reservations: bookingsOf.get(listing.id) ?? [],
                blocks: blocksOf.get(listing.id) ?? [],
                calendarEvents: calendarEvents[index] ?? [],
                now,
            }));
        });
    }

    return result;
}

export async function loadDayAvailabilities(
    params: AvailabilityParams & { date: string }
): Promise<Map<string, DayAvailability>> {
    const { date, ...rest } = params;
    return (await loadDayAvailabilitiesByDate({ ...rest, dates: [date] })).get(date) ?? new Map();
}

export async function loadDayAvailability(params: {
    listingId: string;
    date: string;
    db?: Db;
    excludeReservationId?: string;
    includeCalendar?: boolean;
}) {
    const { listingId, ...rest } = params;
    return (await loadDayAvailabilities({ ...rest, listingIds: [listingId] })).get(listingId) ?? null;
}

type SlotParams = {
    listingId: string;
    date: string;
    startTime: string;
    endTime: string;
    setIds: string[];
    excludeReservationId?: string;
    db?: Db;
    includeCalendar?: boolean;
};

async function checkSlot(
    params: SlotParams,
    check: (day: DayAvailability, window: { start: number; end: number; setIds: string[] }) => string | null
): Promise<string | null> {
    if (!isDateKey(params.date)) return "Please choose a valid booking date.";
    const day = await loadDayAvailability(params);
    if (!day) return "Listing not found";

    return check(day, {
        start: labelToMinutes(params.startTime),
        end: asEndOfDayMinutes(labelToMinutes(params.endTime)),
        setIds: params.setIds,
    });
}

export const checkBookingSlot = (params: SlotParams & { packageDurationHours?: number | null }) =>
    checkSlot(params, (day, window) => checkWindow(day, {
        ...window,
        packageMinutes: Math.max(0, Number(params.packageDurationHours || 0)) * 60,
    }));

export const checkExtensionSlot = (params: SlotParams) => checkSlot(params, checkExtensionWindow);

export const checkSlotNotBooked = (params: SlotParams) => checkSlot(params, checkBookedWindow);
