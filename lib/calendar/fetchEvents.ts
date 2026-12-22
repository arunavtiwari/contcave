import type { calendar_v3 } from "googleapis";

import { withGoogleCalendar } from "@/lib/calendar/client";
import prisma from "@/lib/prismadb";

type EventBoundary = { date?: string; dateTime?: string };
type PublicCalendarBusyEvent = { start: EventBoundary; end: EventBoundary };

const MAX_EVENTS = 2_500;

function toBoundary(value: calendar_v3.Schema$EventDateTime | undefined): EventBoundary | null {
    if (!value?.date && !value?.dateTime) return null;
    return {
        ...(value.date ? { date: value.date } : {}),
        ...(value.dateTime ? { dateTime: value.dateTime } : {}),
    };
}

function toBusyEvent(event: calendar_v3.Schema$Event): PublicCalendarBusyEvent[] {
    const start = toBoundary(event.start);
    const end = toBoundary(event.end);
    return start && end ? [{ start, end }] : [];
}

function isMissingCalendarScope(error: unknown): boolean {
    const { code, status, message } = error as { code?: unknown; status?: unknown; message?: unknown };
    return Number(code) === 403
        || Number(status) === 403
        || (typeof message === "string" && /insufficient (?:authentication )?scopes/i.test(message));
}

export async function fetchListingCalendarEvents(listingId: string): Promise<PublicCalendarBusyEvent[]> {
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        console.warn("[fetchListingCalendarEvents] Google API secrets missing. Skipping sync.");
        return [];
    }

    const listing = await prisma.listing.findUnique({
        where: { id: listingId },
        select: {
            user: {
                select: {
                    googleCalendarConnected: true,
                    accounts: {
                        where: { provider: "google-calendar" },
                        select: { id: true, access_token: true, refresh_token: true },
                        take: 1,
                    },
                },
            },
        },
    });

    const account = listing?.user?.accounts[0];
    if (!listing?.user?.googleCalendarConnected || !account) return [];
    if (!account.access_token && !account.refresh_token) return [];

    const timeMin = new Date();
    timeMin.setMonth(timeMin.getMonth() - 1);
    const timeMax = new Date();
    timeMax.setDate(timeMax.getDate() + 91);

    try {
        const { data } = await withGoogleCalendar(account, (calendar) => calendar.events.list({
            calendarId: "primary",
            timeMin: timeMin.toISOString(),
            timeMax: timeMax.toISOString(),
            singleEvents: true,
            orderBy: "startTime",
            maxResults: MAX_EVENTS,
        }));
        return (data.items ?? []).flatMap(toBusyEvent);
    } catch (error) {
        if (!isMissingCalendarScope(error)) {
            console.error("[fetchListingCalendarEvents] Google Calendar sync failed", {
                listingId,
                error: error instanceof Error ? error.message : String(error),
            });
        }
        return [];
    }
}
