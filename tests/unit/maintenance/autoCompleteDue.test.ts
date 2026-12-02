import { describe, expect, it } from "vitest";

import { autoCompleteDueAt, isAutoCompleteDue } from "@/lib/maintenance/autoCompleteDue";
import { extensionClosedReason } from "@/lib/reservation/status";

const HOUR = 60 * 60 * 1000;
const endAt = new Date("2026-12-01T12:00:00.000Z");
const at = (hoursAfterEnd: number) => new Date(endAt.getTime() + hoursAfterEnd * HOUR);

describe("isAutoCompleteDue", () => {
  it("legacy: un-checked-in bookings right after the end, given up after 48 hours", () => {
    const booking = { endAt, checkedIn: false, v2: false };
    expect(isAutoCompleteDue(booking, at(-0.1))).toBe(false);
    expect(isAutoCompleteDue(booking, at(0))).toBe(true);
    expect(isAutoCompleteDue(booking, at(48))).toBe(true);
    expect(isAutoCompleteDue(booking, at(48.1))).toBe(false);
  });

  it("legacy: checked-in sessions 2 hours after the end, never given up", () => {
    const booking = { endAt, checkedIn: true, v2: false };
    expect(isAutoCompleteDue(booking, at(1.9))).toBe(false);
    expect(isAutoCompleteDue(booking, at(2))).toBe(true);
    expect(isAutoCompleteDue(booking, at(500))).toBe(true);
  });

  it("V2: 24 hours after the end (plan sections 3 and 14), checked in or not, and never given up", () => {
    for (const checkedIn of [false, true]) {
      const booking = { endAt, checkedIn, v2: true };
      expect(isAutoCompleteDue(booking, at(2))).toBe(false);
      expect(isAutoCompleteDue(booking, at(23.9))).toBe(false);
      expect(isAutoCompleteDue(booking, at(24))).toBe(true);
      expect(isAutoCompleteDue(booking, at(24 * 30))).toBe(true);
    }
  });

  it("skips a booking whose schedule can't be read", () => {
    expect(isAutoCompleteDue({ endAt: null, checkedIn: false, v2: true }, at(100))).toBe(false);
  });
});

describe("autoCompleteDueAt", () => {
  it("schedules a checked-in legacy session 2 hours after the end and a V2 one 24 hours after", () => {
    expect(autoCompleteDueAt({ endAt, checkedIn: true, v2: false })).toEqual(at(2));
    expect(autoCompleteDueAt({ endAt, checkedIn: false, v2: false })).toEqual(at(0));
    expect(autoCompleteDueAt({ endAt, checkedIn: true, v2: true })).toEqual(at(24));
  });
});

describe("extensionClosedReason", () => {
  const session = { startDate: new Date("2026-12-01T00:00:00.000Z"), startTime: "10:00 AM", endTime: "12:00 PM" };
  const slotEnd = new Date("2026-12-01T12:00:00+05:30");
  const after = (minutes: number) => new Date(slotEnd.getTime() + minutes * 60 * 1000);

  it("V2: open while the slot runs, closed once it has ended, even though the session stays checked in for 24 hours", () => {
    expect(extensionClosedReason({ ...session, v2: true, now: after(-1) })).toBeNull();
    expect(extensionClosedReason({ ...session, v2: true, now: after(0) })).toMatch(/has ended/);
    expect(extensionClosedReason({ ...session, v2: true, now: after(60 * 23) })).toMatch(/has ended/);
  });

  it("legacy: keeps its window until auto-complete", () => {
    expect(extensionClosedReason({ ...session, v2: false, now: after(90) })).toBeNull();
  });
});
