import { describe, expect, it } from "vitest";

import type { InvoiceLineItem, InvoiceTaxBreakup } from "@/lib/invoice/pdfBlob";
import { reconcileLineItems } from "@/lib/invoice/reconcileLineItems";

const sum = (items: InvoiceLineItem[], field: "taxableValue" | "cgstAmount" | "sgstAmount" | "igstAmount") =>
  Math.round(items.reduce((total, item) => total + (item[field] ?? 0) * 100, 0)) / 100;

const line = (taxableValue: number, cgstAmount: number, sgstAmount: number): InvoiceLineItem => ({
  description: "Line",
  rate: taxableValue,
  taxableValue,
  cgstRate: 0.09,
  cgstAmount,
  sgstRate: 0.09,
  sgstAmount,
  igstRate: 0,
  igstAmount: 0,
});

describe("reconcileLineItems", () => {
  it("makes three ₹100 payments add up exactly to the ₹300 invoice totals", () => {
    const totals: InvoiceTaxBreakup = {
      taxableValue: 254.24,
      cgstRate: 0.09,
      cgstAmount: 22.88,
      sgstRate: 0.09,
      sgstAmount: 22.88,
      igstRate: 0,
      igstAmount: 0,
      totalTax: 45.76,
    };
    const items = reconcileLineItems([line(84.75, 7.63, 7.63), line(84.75, 7.63, 7.63), line(84.75, 7.63, 7.63)], totals);

    expect(sum(items, "taxableValue")).toBe(254.24);
    expect(sum(items, "cgstAmount")).toBe(22.88);
    expect(sum(items, "sgstAmount")).toBe(22.88);
    expect(sum(items, "igstAmount")).toBe(0);
    expect(items[2]).toMatchObject({ taxableValue: 84.74, rate: 84.74, cgstAmount: 7.62, sgstAmount: 7.62 });
    expect(items[0]).toMatchObject({ taxableValue: 84.75, cgstAmount: 7.63 });
  });

  it("leaves lines untouched when they already add up", () => {
    const totals: InvoiceTaxBreakup = {
      taxableValue: 2000,
      cgstRate: 0,
      cgstAmount: 0,
      sgstRate: 0,
      sgstAmount: 0,
      igstRate: 0.18,
      igstAmount: 360,
      totalTax: 360,
    };
    const items = [
      { ...line(1200, 0, 0), igstRate: 0.18, igstAmount: 216 },
      { ...line(800, 0, 0), igstRate: 0.18, igstAmount: 144 },
    ];
    expect(reconcileLineItems(items, totals)).toEqual(items);
  });
});
