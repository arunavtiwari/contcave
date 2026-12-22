import { describe, expect, it } from "vitest";

import { bookingStartAt, canCancel, cancellationFee, cancelledStatus, refundShare } from "@/lib/reservation/cancellationPolicy";

const HOUR = 60 * 60 * 1000;
const booking = { invoiceFlow: "V2" as const, status: "CONFIRMED" as const, startDate: new Date("2026-12-10T00:00:00.000Z"), startTime: "11:00 AM" };
const startAt = bookingStartAt(booking)!;
const before = (ms: number) => new Date(startAt.getTime() - ms);
const booked = { confirmedAt: before(500 * HOUR), startAt };

describe("cancellation policy", () => {
  it("starts the booking at its IST start time", () => {
    expect(startAt.toISOString()).toBe("2026-12-10T05:30:00.000Z");
  });

  it("refunds a customer in full from 72 hours before the start", () => {
    expect(refundShare("CUSTOMER", booked, before(72 * HOUR))).toBe(1);
    expect(refundShare("CUSTOMER", booked, before(200 * HOUR))).toBe(1);
  });

  it("refunds half from 24 hours up to (not including) 72 hours", () => {
    expect(refundShare("CUSTOMER", booked, before(72 * HOUR - 1))).toBe(0.5);
    expect(refundShare("CUSTOMER", booked, before(24 * HOUR))).toBe(0.5);
  });

  it("refunds everything for 24 hours after confirmation while the start is at least 48 hours away", () => {
    const share = (confirmedBefore: number, cancelledBefore: number) => refundShare("CUSTOMER", { confirmedAt: before(confirmedBefore), startAt }, before(cancelledBefore));
    expect(share(74 * HOUR, 50 * HOUR)).toBe(1);
    expect(share(74 * HOUR + 1, 50 * HOUR)).toBe(0.5);
    expect(share(50 * HOUR, 48 * HOUR)).toBe(1);
    expect(share(50 * HOUR, 48 * HOUR - 1)).toBe(0.5);
    expect(share(10 * HOUR, 9 * HOUR)).toBe(0);
  });

  it("refunds nothing under 24 hours", () => {
    expect(refundShare("CUSTOMER", booked, before(24 * HOUR - 1))).toBe(0);
    expect(refundShare("CUSTOMER", booked, before(60_000))).toBe(0);
  });

  it("refunds everything when the studio cancels or misrepresented itself, whenever it happens", () => {
    expect(refundShare("STUDIO", booked, before(HOUR))).toBe(1);
    expect(refundShare("MISREPRESENTATION", booked, new Date(startAt.getTime() + HOUR))).toBe(1);
  });

  it("keeps the cancellation fee only from a customer's otherwise full refund, at the booking's own rate", () => {
    expect(cancellationFee("CUSTOMER", 1, 2832, 2.3)).toBe(65.14);
    expect(cancellationFee("CUSTOMER", 1, 2832, null)).toBe(0);
    expect(cancellationFee("CUSTOMER", 0.5, 2832, 2.3)).toBe(0);
    expect(cancellationFee("CUSTOMER", 0, 2832, 2.3)).toBe(0);
    expect(cancellationFee("STUDIO", 1, 2832, 2.3)).toBe(0);
    expect(cancellationFee("MISREPRESENTATION", 1, 2832, 2.3)).toBe(0);
  });

  it("ends in REFUNDED, PARTIALLY_REFUNDED or CANCELLED by what was refunded", () => {
    expect(cancelledStatus(1)).toBe("REFUNDED");
    expect(cancelledStatus(0.5)).toBe("PARTIALLY_REFUNDED");
    expect(cancelledStatus(0)).toBe("CANCELLED");
  });

  it("lets the customer and studio cancel a confirmed V2 booking only before it starts", () => {
    expect(canCancel(booking, "CUSTOMER", { now: before(HOUR) })).toBe(true);
    expect(canCancel(booking, "STUDIO", { now: before(HOUR) })).toBe(true);
    expect(canCancel(booking, "CUSTOMER", { now: new Date(startAt.getTime() + 1) })).toBe(false);
    expect(canCancel({ ...booking, status: "CHECKED_IN" }, "STUDIO", { now: before(HOUR) })).toBe(false);
    expect(canCancel({ ...booking, invoiceFlow: "LEGACY" }, "CUSTOMER", { now: before(HOUR) })).toBe(false);
  });

  it("lets only ContCave staff cancel an older booking", () => {
    const older = { ...booking, invoiceFlow: "LEGACY" as const };
    expect(canCancel(older, "CUSTOMER", { now: before(HOUR), staff: true })).toBe(true);
    expect(canCancel({ ...older, status: "COMPLETED" }, "MISREPRESENTATION", { staff: true })).toBe(true);
    expect(canCancel(older, "STUDIO", { now: before(HOUR) })).toBe(false);
  });

  it("lets a customer withdraw an unapproved request on either flow", () => {
    expect(canCancel({ ...booking, status: "PENDING_APPROVAL", invoiceFlow: "LEGACY" }, "CUSTOMER", { now: before(HOUR) })).toBe(true);
    expect(canCancel({ ...booking, status: "PENDING_APPROVAL" }, "STUDIO", { now: before(HOUR) })).toBe(false);
  });

  it("lets ContCave cancel for misrepresentation until the booking is refunded", () => {
    expect(canCancel({ ...booking, status: "COMPLETED" }, "MISREPRESENTATION")).toBe(true);
    expect(canCancel({ ...booking, status: "REFUNDED" }, "MISREPRESENTATION")).toBe(false);
  });
});
