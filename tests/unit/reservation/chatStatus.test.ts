import { ReservationStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { CHAT_DAYS_AFTER_COMPLETION, isChatOpen, isChatReadOnly } from "@/lib/reservation/status";
import { DAY_MS } from "@/lib/time";

const completedAt = new Date("2026-12-01T10:00:00.000Z");
const closesAt = completedAt.getTime() + CHAT_DAYS_AFTER_COMPLETION * DAY_MS;
const completed = (time: number) => ({ status: "COMPLETED" as const, completedAt, now: new Date(time) });

describe("booking chat", () => {
  it("is open for accepted bookings and closed at once for cancelled, refunded and no-show ones", () => {
    const statuses = Object.values(ReservationStatus).filter((status) => status !== "COMPLETED");
    expect(statuses.filter((status) => isChatOpen({ status }))).toEqual(["CONFIRMED", "CHECKED_IN"]);
    expect(statuses.filter((status) => isChatReadOnly({ status }))).toEqual(["NO_SHOW", "CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED"]);
  });

  it("stays open for exactly 7 days after completion", () => {
    expect(closesAt).toBe(Date.parse("2026-12-08T10:00:00.000Z"));
    expect(isChatOpen(completed(completedAt.getTime()))).toBe(true);
    expect(isChatOpen(completed(closesAt))).toBe(true);
    expect(isChatOpen(completed(closesAt + 1))).toBe(false);
    expect(isChatReadOnly(completed(closesAt + 1))).toBe(true);
  });

  it("reads the serialized completion time the dashboard gets", () => {
    const booking = { ...completed(closesAt), completedAt: completedAt.toISOString() };
    expect(isChatOpen(booking)).toBe(true);
    expect(isChatOpen({ ...booking, now: new Date(closesAt + 1) })).toBe(false);
  });

  it("is closed for a completed booking without a completion time", () => {
    expect(isChatReadOnly({ status: "COMPLETED", completedAt: null })).toBe(true);
    expect(isChatReadOnly({ status: "COMPLETED" })).toBe(true);
  });
});
