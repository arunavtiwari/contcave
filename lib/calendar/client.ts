import "server-only";

import { type calendar_v3, google } from "googleapis";

import { getGoogleClientCredentials, isGoogleCalendarAuthError, refreshGoogleCalendarAccessToken } from "@/lib/calendar/oauth";

export type CalendarAccount = {
    id: string;
    access_token: string | null;
    refresh_token: string | null;
};

const REQUEST_TIMEOUT_MS = 10_000;

export async function withGoogleCalendar<T>(
    account: CalendarAccount,
    call: (calendar: calendar_v3.Calendar) => Promise<T>
): Promise<T> {
    const { clientId, clientSecret } = getGoogleClientCredentials();
    const auth = new google.auth.OAuth2(clientId, clientSecret);
    const calendar = google.calendar({ version: "v3", auth, timeout: REQUEST_TIMEOUT_MS });
    const refresh = async (refreshToken: string) => {
        const { access_token } = await refreshGoogleCalendarAccessToken(account.id, refreshToken);
        auth.setCredentials({ access_token });
    };

    if (account.access_token) auth.setCredentials({ access_token: account.access_token });
    else if (account.refresh_token) await refresh(account.refresh_token);
    else throw new Error("Google Calendar account has no stored tokens");

    try {
        return await call(calendar);
    } catch (error) {
        if (!account.refresh_token || !isGoogleCalendarAuthError(error)) throw error;
        await refresh(account.refresh_token);
        return await call(calendar);
    }
}
