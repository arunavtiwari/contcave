import { describe, expect, it } from "vitest";

import { allocateRefund, refundAmountFor } from "@/lib/refund/allocate";

const at = (day: number) => new Date(Date.UTC(2026, 11, day));
const payments = [
  { id: "base", createdAt: at(1), refundable: 2832 },
  { id: "extension", createdAt: at(3), refundable: 708 },
  { id: "service", createdAt: at(2), refundable: 118 },
];

describe("allocateRefund (plan section 6)", () => {
  it("takes a refund from the newest payment first", () => {
    expect(allocateRefund(500, payments)).toEqual([{ id: "extension", amount: 500 }]);
    expect(allocateRefund(800, payments)).toEqual([{ id: "extension", amount: 708 }, { id: "service", amount: 92 }]);
  });

  it("refunds everything across all payments to the paisa", () => {
    expect(allocateRefund(3658, payments)).toEqual([
      { id: "extension", amount: 708 },
      { id: "service", amount: 118 },
      { id: "base", amount: 2832 },
    ]);
  });

  it("skips payments already refunded and handles paise", () => {
    expect(allocateRefund(10.01, [{ id: "a", createdAt: at(5), refundable: 0 }, { id: "b", createdAt: at(4), refundable: 20.5 }]))
      .toEqual([{ id: "b", amount: 10.01 }]);
  });

  it("refuses more than is left to refund, or nothing", () => {
    expect(() => allocateRefund(3658.01, payments)).toThrow(/more than/);
    expect(() => allocateRefund(0, payments)).toThrow(/greater than zero/);
  });

  it("works out half of what was paid to the paisa", () => {
    expect(refundAmountFor(0.5, [{ id: "base", createdAt: at(1), refundable: 2832 }])).toBe(1416);
    expect(refundAmountFor(0.5, [{ id: "base", createdAt: at(1), refundable: 1180.01 }])).toBe(590.01);
    expect(refundAmountFor(0, payments)).toBe(0);
  });
});
