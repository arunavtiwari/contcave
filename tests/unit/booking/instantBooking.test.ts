import { describe, expect, it } from "vitest";

import { confirmsInstantly } from "@/lib/booking/instantBooking";
import { HOUR_MS } from "@/lib/time";

const bookedAt = new Date("2026-12-22T06:00:00.000Z");
const startsIn = (hours: number) => new Date(bookedAt.getTime() + hours * HOUR_MS);

describe("confirmsInstantly", () => {
  it("confirms an instant booking at once only with 24 hours' notice", () => {
    expect(confirmsInstantly(true, startsIn(24), bookedAt)).toBe(true);
    expect(confirmsInstantly(true, new Date(startsIn(24).getTime() - 1), bookedAt)).toBe(false);
  });

  it("always asks the host when the studio has no instant booking", () => {
    expect(confirmsInstantly(false, startsIn(200), bookedAt)).toBe(false);
    expect(confirmsInstantly(null, startsIn(200), bookedAt)).toBe(false);
  });
});
