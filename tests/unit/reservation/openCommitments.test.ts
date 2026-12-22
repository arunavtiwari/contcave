import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prismadb", () => ({ default: {} }));

import { openCommitmentsMessage } from "@/lib/reservation/openCommitments";

const goal = "deactivate your account";

describe("openCommitmentsMessage", () => {
  it("is null when everything is settled", () => {
    expect(openCommitmentsMessage(goal, { bookings: 0, refunds: 0, payouts: 0 })).toBeNull();
  });

  it("names everything still open and what to do about bookings", () => {
    expect(openCommitmentsMessage(goal, { bookings: 2, refunds: 1, payouts: 1 }))
      .toBe("You can't deactivate your account yet: there are 2 open bookings, 1 refund in progress and 1 payout still to be sent. Complete or cancel the bookings first, then try again.");
  });

  it("asks only to wait when just money is moving", () => {
    expect(openCommitmentsMessage(goal, { bookings: 0, refunds: 0, payouts: 1 }))
      .toBe("You can't deactivate your account yet: there is 1 payout still to be sent. Try again once this is settled.");
  });
});
