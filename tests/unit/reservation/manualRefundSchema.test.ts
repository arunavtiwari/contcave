import { describe, expect, it } from "vitest";

import { adminCancelBookingSchema, adminRefundBookingSchema, manualRefundFrom } from "@/schemas/reservation";

const reservationId = "507f1f77bcf86cd799439011";

describe("manual refund fields", () => {
  it("are optional on admin cancellations and refunds", () => {
    expect(adminCancelBookingSchema.safeParse({ reservationId, kind: "CUSTOMER" }).success).toBe(true);
    expect(adminRefundBookingSchema.safeParse({ reservationId, amount: 100, reason: "Studio closed", idempotencyKey: "refund-key-1" }).success).toBe(true);
  });

  it("trim the mode and reject one shorter than two characters", () => {
    const parsed = adminCancelBookingSchema.parse({ reservationId, kind: "CUSTOMER", manualRefundMode: "  UPI  ", manualRefundReference: " UTR1 " });
    expect(parsed).toMatchObject({ manualRefundMode: "UPI", manualRefundReference: "UTR1" });
    expect(adminCancelBookingSchema.safeParse({ reservationId, kind: "CUSTOMER", manualRefundMode: " U " }).success).toBe(false);
  });

  it("become the refund record only when a mode is given", () => {
    expect(manualRefundFrom({ manualRefundMode: "Cash", manualRefundReference: "" })).toEqual({ mode: "Cash", reference: null });
    expect(manualRefundFrom({ manualRefundReference: "UTR1" })).toBeUndefined();
  });
});
