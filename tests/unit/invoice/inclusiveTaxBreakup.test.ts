import { describe, expect, it } from "vitest";

import { inclusiveTaxBreakup } from "@/lib/invoice/inclusiveTaxBreakup";

const toPaise = (value: number) => Math.round(value * 100);

describe("inclusiveTaxBreakup", () => {
  it("splits ₹1,180 into ₹1,000 + ₹180 GST, same as before", () => {
    expect(inclusiveTaxBreakup(1180, false)).toMatchObject({ taxableValue: 1000, igstAmount: 180, totalTax: 180 });
    expect(inclusiveTaxBreakup(1180, true)).toMatchObject({ taxableValue: 1000, cgstAmount: 90, sgstAmount: 90, totalTax: 180 });
  });

  it("adds back up to exactly what was paid where separate rounding used to be off by a paisa", () => {
    expect(inclusiveTaxBreakup(100, true)).toMatchObject({ taxableValue: 84.74, cgstAmount: 7.63, sgstAmount: 7.63, totalTax: 15.26 });
    for (const paid of [100, 300, 499, 1416, 2360, 2832, 12345.67, 1, 0.5]) {
      for (const intraState of [true, false]) {
        const tax = inclusiveTaxBreakup(paid, intraState);
        expect(toPaise(tax.taxableValue) + toPaise(tax.cgstAmount) + toPaise(tax.sgstAmount) + toPaise(tax.igstAmount)).toBe(toPaise(paid));
        expect(toPaise(tax.totalTax)).toBe(toPaise(tax.cgstAmount) + toPaise(tax.sgstAmount) + toPaise(tax.igstAmount));
      }
    }
  });
});
