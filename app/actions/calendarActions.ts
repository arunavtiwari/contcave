"use server";

import getCurrentUser from "@/app/actions/getCurrentUser";
import { withGoogleCalendar } from "@/lib/calendar/client";
import { isObjectId } from "@/lib/db/objectId";
import prisma from "@/lib/prismadb";

const MAX_EVENTS = 2500;

function toOwnerCalendarEvents(events: Array<{
    id?: string | null;
    summary?: string | null;
    description?: string | null;
    start?: { date?: string | null; dateTime?: string | null } | null;
    end?: { date?: string | null; dateTime?: string | null } | null;
}>) {
    return events.flatMap((event) => {
        if (!event.id || (!event.start?.date && !event.start?.dateTime)) return [];
        return [{
            id: event.id,
            summary: event.summary || undefined,
            description: event.description || undefined,
            start: {
                ...(event.start?.date ? { date: event.start.date } : {}),
                ...(event.start?.dateTime ? { dateTime: event.start.dateTime } : {}),
            },
            end: {
                ...(event.end?.date ? { date: event.end.date } : {}),
                ...(event.end?.dateTime ? { dateTime: event.end.dateTime } : {}),
            },
        }];
    });
}

/**
 * Fetch calendar events for a listing
 */
export async function getCalendarEventsAction(listingId?: string) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser?.id) return [];

        if (listingId) {
            const normalizedListingId = listingId.trim();
            if (!normalizedListingId || normalizedListingId.length > 200) return [];
            const listing = await prisma.listing.findUnique({
                where: isObjectId(normalizedListingId) ? { id: normalizedListingId } : { slug: normalizedListingId },
                select: { userId: true },
            });
            if (!listing || listing.userId !== currentUser.id) return [];
        }

        const account = await prisma.account.findFirst({
            where: { userId: currentUser.id, provider: "google-calendar" },
            select: { id: true, refresh_token: true, access_token: true },
        });
        if (!account || (!account.access_token && !account.refresh_token)) return [];

        const timeMin = new Date();
        timeMin.setMonth(timeMin.getMonth() - 1);
        const timeMax = new Date();
        timeMax.setMonth(timeMax.getMonth() + 2);

        const { data } = await withGoogleCalendar(account, (calendar) => calendar.events.list({
            calendarId: "primary",
            timeMin: timeMin.toISOString(),
            timeMax: timeMax.toISOString(),
            singleEvents: true,
            orderBy: "startTime",
            maxResults: MAX_EVENTS,
        }));
        return toOwnerCalendarEvents(data.items || []);
    } catch (error: unknown) {
        if (error instanceof Error) {
            console.error('[getCalendarEventsAction] Error:', error.message);
        } else {
            console.error('[getCalendarEventsAction] Unknown Error:', error);
        }
        return [];
    }
}

