import { describe, expect, it } from "vitest";

import { calculateEndTime, hourlyBookingPrice, offlineBookingDefaults, withoutUnusedPackage } from "@/components/admin/offline-booking/bookingValues";

const studio = { id: "studio", price: 1000, hasSets: false, sets: [], additionalSetPricingType: null };

describe("offline booking values", () => {
  it("defaults to today's date in India before 05:30 IST", () => {
    expect(offlineBookingDefaults(new Date("2026-12-21T20:00:00Z")).bookingDate).toBe("2026-12-22");
  });

  it("adds half hours and wraps past midnight", () => {
    expect(calculateEndTime("10:00 AM", 1.5)).toBe("11:30 AM");
    expect(calculateEndTime("11:00 PM", 2)).toBe("01:00 AM");
    expect(calculateEndTime("12:00 AM", 12)).toBe("12:00 PM");
  });

  it("prices half hours for a studio without sets", () => {
    expect(hourlyBookingPrice(studio, [], 1.5)).toBe(1500);
  });

  it("drops a leftover package from an hourly booking only", () => {
    const values = { ...offlineBookingDefaults(), packageId: "pkg", packageName: "Full day" };
    expect(withoutUnusedPackage(values)).toMatchObject({ packageId: "", packageName: "" });
    expect(withoutUnusedPackage({ ...values, bookingType: "PACKAGE" })).toMatchObject({ packageId: "pkg", packageName: "Full day" });
  });
});
