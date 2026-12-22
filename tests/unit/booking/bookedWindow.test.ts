import { describe, expect, it } from "vitest";

import { buildDayAvailability, checkBookedWindow, STUDIO_ALREADY_BOOKED } from "@/lib/booking/dayAvailability";

const now = new Date("2026-10-01T06:00:00Z");
const studio = { operationalHours: { start: "9:00 AM", end: "9:00 PM" }, minimumBookingHours: 2, hasSets: false, setIds: [] };
const studioWithSets = { ...studio, hasSets: true, setIds: ["a", "b"] };
const booking = { startTime: "10:15 AM", endTime: "12:15 PM" };

describe("checkBookedWindow", () => {
    it("finds overlaps that do not line up with 30-minute slots", () => {
        const day = buildDayAvailability({ date: "2026-10-05", listing: studio, bookings: [booking], blocks: [], now });
        expect(checkBookedWindow(day, { start: 720, end: 840, setIds: ["a"] })).toBe(STUDIO_ALREADY_BOOKED);
        expect(checkBookedWindow(day, { start: 735, end: 840, setIds: [] })).toBeNull();
    });

    it("compares only the selected sets, or every set when none is selected", () => {
        const day = buildDayAvailability({ date: "2026-10-05", listing: studioWithSets, bookings: [{ ...booking, setIds: ["a"] }], blocks: [], now });
        expect(checkBookedWindow(day, { start: 660, end: 780, setIds: ["a", "b"] })).toBe(STUDIO_ALREADY_BOOKED);
        expect(checkBookedWindow(day, { start: 660, end: 780, setIds: ["b"] })).toBeNull();
        expect(checkBookedWindow(day, { start: 660, end: 780, setIds: [] })).toBe(STUDIO_ALREADY_BOOKED);
    });

    it("lets staff book over blocks and outside opening hours, but not with an invalid range", () => {
        const day = buildDayAvailability({ date: "2026-10-05", listing: studio, bookings: [], blocks: [booking], now });
        expect(checkBookedWindow(day, { start: 420, end: 660, setIds: [] })).toBeNull();
        expect(checkBookedWindow(day, { start: 720, end: 660, setIds: [] })).toBe("End time must be after start time.");
        expect(checkBookedWindow(day, { start: Number.NaN, end: 660, setIds: [] })).toBe("Please choose a valid start and end time.");
    });
});
