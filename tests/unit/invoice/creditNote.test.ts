import { describe, expect, it } from "vitest";

import { isFinancialCreditNote } from "@/lib/invoice/creditNote";

describe("credit-note GST deadline (s.34(2), plan 15 correction 1)", () => {
  const invoiceDate = new Date("2026-12-05T06:00:00.000Z");

  it("allows GST credit notes until 30 November after the invoice's financial year ends, in IST", () => {
    expect(isFinancialCreditNote(invoiceDate, new Date("2027-11-30T18:29:59.999Z"))).toBe(false);
    expect(isFinancialCreditNote(invoiceDate, new Date("2027-11-30T18:30:00.000Z"))).toBe(true);
  });

  it("uses the financial year of the invoice: a March invoice has an earlier deadline than an April one", () => {
    expect(isFinancialCreditNote(new Date("2027-03-31T12:00:00.000Z"), new Date("2027-12-01T00:00:00.000Z"))).toBe(true);
    expect(isFinancialCreditNote(new Date("2027-04-01T12:00:00.000Z"), new Date("2027-12-01T00:00:00.000Z"))).toBe(false);
  });

  it("ends earlier when the supplier filed its annual return before 30 November", () => {
    const annualReturn = new Date("2027-09-15T06:30:00.000Z");
    expect(isFinancialCreditNote(invoiceDate, new Date("2027-09-15T06:29:00.000Z"), annualReturn)).toBe(false);
    expect(isFinancialCreditNote(invoiceDate, new Date("2027-09-16T00:00:00.000Z"), annualReturn)).toBe(true);
    expect(isFinancialCreditNote(invoiceDate, new Date("2027-11-01T00:00:00.000Z"), new Date("2028-01-01T00:00:00.000Z"))).toBe(false);
  });
});
