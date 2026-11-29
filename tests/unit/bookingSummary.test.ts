import { describe, expect, it } from "vitest";

import { bookingSummary } from "@/lib/chat/bookingDisplay";

const booking = {
  startDate: "2026-12-02T00:00:00.000Z",
  startTime: "16:30",
  endTime: "21:30",
  totalPrice: 4800,
  selectedAddons: [{ name: "Extra lights", qty: 2, price: 400 }],
};

describe("bookingSummary", () => {
  it("lists date, 12-hour time and duration in sentence case without colons", () => {
    const { details } = bookingSummary(booking);
    expect(details.map((line) => line.label)).toEqual(["Date", "Time", "Duration"]);
    expect(details[1].value).toMatch(/4:30 PM – 9:30 PM/i);
    expect(details[2].value).toBe("5 hours");
  });

  it("splits the total into the studio charge and each add-on", () => {
    expect(bookingSummary(booking)).toMatchObject({
      charges: [
        { label: "Studio", amount: 4000 },
        { label: "Extra lights × 2", amount: 800 },
      ],
      total: 4800,
    });
  });

  it("shows only the studio line when there are no add-ons", () => {
    const { charges } = bookingSummary({ ...booking, selectedAddons: null });
    expect(charges).toEqual([{ label: "Studio", amount: 4800 }]);
  });

  it("uses the singular for a one-hour booking", () => {
    expect(bookingSummary({ ...booking, endTime: "17:30" }).details[2].value).toBe("1 hour");
  });
});
