import { ReservationStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { isChatOpen, isChatReadOnly } from "@/lib/reservation/status";

const statusesWhere = (rule: (status: ReservationStatus) => boolean) => Object.values(ReservationStatus).filter(rule);

describe("booking chat", () => {
  it("is open only while an accepted booking is active", () => {
    expect(statusesWhere(isChatOpen)).toEqual(["CONFIRMED", "CHECKED_IN"]);
  });

  it("is read-only once the booking is over", () => {
    expect(statusesWhere(isChatReadOnly)).toEqual(["COMPLETED", "NO_SHOW", "CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED"]);
  });
});
