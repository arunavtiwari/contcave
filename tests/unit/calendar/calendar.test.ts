import { beforeEach, describe, expect, it, vi } from "vitest";

const { refresh, setCredentials } = vi.hoisted(() => ({ refresh: vi.fn(), setCredentials: vi.fn() }));
vi.mock("@/lib/prismadb", () => ({ default: {} }));
vi.mock("@/lib/calendar/oauth", () => ({
  getGoogleClientCredentials: () => ({ clientId: "id", clientSecret: "secret" }),
  isGoogleCalendarAuthError: (error: { status?: number }) => error.status === 401,
  refreshGoogleCalendarAccessToken: refresh,
}));
vi.mock("googleapis", () => ({
  google: {
    auth: {
      OAuth2: class {
        setCredentials = setCredentials;
      },
    },
    calendar: () => ({}),
  },
}));

const { withGoogleCalendar } = await import("@/lib/calendar/client");
const { isSameCalendarEvent } = await import("@/lib/calendar/createEvent");

const account = { id: "acc", access_token: "old", refresh_token: "refresh" };

describe("withGoogleCalendar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    refresh.mockResolvedValue({ access_token: "new" });
  });

  it("refreshes the token once and retries when Google rejects it", async () => {
    const call = vi.fn().mockRejectedValueOnce({ status: 401 }).mockResolvedValueOnce("ok");
    await expect(withGoogleCalendar(account, call)).resolves.toBe("ok");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(setCredentials).toHaveBeenLastCalledWith({ access_token: "new" });
  });

  it("does not retry other errors", async () => {
    const call = vi.fn().mockRejectedValue({ status: 500 });
    await expect(withGoogleCalendar(account, call)).rejects.toEqual({ status: 500 });
    expect(call).toHaveBeenCalledTimes(1);
  });
});

describe("isSameCalendarEvent", () => {
  const input = { title: "Booking: Loft", startIso: "2026-12-22T04:30:00.000Z", endIso: "2026-12-22T06:30:00.000Z" };

  it("matches the times Google returns in the calendar's own time zone", () => {
    const event = {
      summary: "Booking: Loft",
      start: { dateTime: "2026-12-22T10:00:00+05:30" },
      end: { dateTime: "2026-12-22T12:00:00+05:30" },
    };
    expect(isSameCalendarEvent(event, input)).toBe(true);
    expect(isSameCalendarEvent({ ...event, end: { dateTime: "2026-12-22T13:00:00+05:30" } }, input)).toBe(false);
    expect(isSameCalendarEvent({ summary: input.title, start: { date: "2026-12-22" }, end: { date: "2026-12-23" } }, input)).toBe(false);
  });
});
