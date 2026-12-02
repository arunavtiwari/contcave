import { describe, expect, it } from "vitest";

import { refundIdFor } from "@/lib/refund/records";
import { cancellationRefundKey, cancellationSettledBefore, goodwillRefundKey } from "@/lib/reservation/refundKeys";

const RESERVATION_ID = "0123456789abcdef01234567";

describe("cancellationRefundKey", () => {
  it("is the same for one cancellation attempt, so finishing it reuses its Cashfree refund ids", () => {
    const cancelledAt = new Date("2026-12-02T10:00:00.000Z");
    expect(cancellationRefundKey(RESERVATION_ID, new Date(cancelledAt))).toBe(cancellationRefundKey(RESERVATION_ID, cancelledAt));
  });

  it("differs for each attempt, so a refund Cashfree failed never blocks a later cancellation", () => {
    expect(cancellationRefundKey(RESERVATION_ID, new Date("2026-12-02T10:00:00.000Z"))).not.toBe(cancellationRefundKey(RESERVATION_ID, new Date("2026-12-02T10:00:00.001Z")));
  });

  it("fits Cashfree's 40-character refund id", () => {
    const key = cancellationRefundKey(RESERVATION_ID, new Date());
    expect(key).toMatch(/^rf_cx[0-9a-f]{10}$/);
    expect(refundIdFor(key, RESERVATION_ID)).toHaveLength(40);
  });
});

describe("cancellationSettledBefore", () => {
  it("leaves cancellations from the last five minutes to the request still making them", () => {
    const now = new Date("2026-12-02T10:00:00.000Z");
    expect(cancellationSettledBefore(now)).toEqual(new Date("2026-12-02T09:55:00.000Z"));
  });
});

describe("goodwillRefundKey", () => {
  it("is stable per refund dialog and rejects a malformed key", () => {
    const dialog = crypto.randomUUID();
    expect(goodwillRefundKey(dialog)).toBe(goodwillRefundKey(dialog));
    expect(goodwillRefundKey(dialog)).toMatch(/^rf_gw[0-9a-f]{10}$/);
    expect(() => goodwillRefundKey("short")).toThrow(/Reopen the refund dialog/);
  });
});
