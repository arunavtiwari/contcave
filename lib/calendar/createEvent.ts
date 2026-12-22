import type { calendar_v3 } from "googleapis";

import { withGoogleCalendar } from "@/lib/calendar/client";
import prisma from "@/lib/prismadb";

type CalendarEventInput = {
    userId: string;
    title: string;
    startIso: string;
    endIso: string;
};

const INSERT_RETRY_DELAYS_MS = [500, 1_000, 2_000];

function isTransientError(error: unknown): boolean {
    const { code, status: rawStatus, message } = error as { code?: unknown; status?: unknown; message?: unknown };
    const status = Number(code || rawStatus || 0);
    if (status === 0 || status === 429 || (status >= 500 && status < 600)) return true;
    return typeof message === "string" && /rate limit|quota|backend error/i.test(message);
}

export function isSameCalendarEvent(event: calendar_v3.Schema$Event, input: Omit<CalendarEventInput, "userId">): boolean {
    const startsAt = Date.parse(event.start?.dateTime ?? "");
    const endsAt = Date.parse(event.end?.dateTime ?? "");
    return event.summary?.trim() === input.title.trim()
        && startsAt === Date.parse(input.startIso)
        && endsAt === Date.parse(input.endIso);
}

async function insertEvent(calendar: calendar_v3.Calendar, input: CalendarEventInput) {
    const requestBody = {
        summary: input.title,
        start: { dateTime: input.startIso, timeZone: "UTC" },
        end: { dateTime: input.endIso, timeZone: "UTC" },
    };

    for (let attempt = 0; ; attempt += 1) {
        try {
            return (await calendar.events.insert({ calendarId: "primary", requestBody })).data;
        } catch (error) {
            const delayMs = INSERT_RETRY_DELAYS_MS[attempt];
            if (delayMs === undefined || !isTransientError(error)) throw error;
            await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
    }
}

export async function ensureCalendarEventForUser(input: CalendarEventInput) {
    const account = await prisma.account.findFirst({
        where: { userId: input.userId, provider: "google-calendar" },
        select: { id: true, refresh_token: true, access_token: true },
    });
    if (!account || (!account.refresh_token && !account.access_token)) return null;

    return await withGoogleCalendar(account, async (calendar) => {
        const { data } = await calendar.events.list({
            calendarId: "primary",
            timeMin: new Date(input.startIso).toISOString(),
            timeMax: new Date(input.endIso).toISOString(),
            singleEvents: true,
            q: input.title,
            orderBy: "startTime",
        });
        return data.items?.find((event) => isSameCalendarEvent(event, input)) ?? await insertEvent(calendar, input);
    });
}
