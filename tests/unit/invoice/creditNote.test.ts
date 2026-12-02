import { describe, expect, it } from "vitest";

import { creditNoteTaxReductionDate, isFinancialCreditNote, recipientReversalPending, recipientReversalProblem } from "@/lib/invoice/creditNote";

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

describe("recipient reversal on business credit notes (s.34(2) proviso, plan 15 correction 2)", () => {
  const issuedAt = new Date("2027-01-20T10:00:00.000Z");
  const pending = { issuedAt, pendingRecipientReversal: true, reversalRecordedAt: null };

  it("reduces the supplier's GST at issue unless the recipient must reverse first", () => {
    expect(creditNoteTaxReductionDate({ issuedAt, pendingRecipientReversal: false })).toBe(issuedAt);
    expect(creditNoteTaxReductionDate(pending)).toBeNull();
    expect(recipientReversalPending(pending)).toBe(true);
  });

  it("counts the reduction from the recorded reversal and stops showing it as pending", () => {
    const reversedAt = new Date("2027-02-03T00:00:00.000Z");
    const recorded = { ...pending, reversalRecordedAt: reversedAt };
    expect(creditNoteTaxReductionDate(recorded)).toBe(reversedAt);
    expect(recipientReversalPending(recorded)).toBe(false);
  });

  it("accepts a reversal from the credit note's IST day up to now, once", () => {
    const now = new Date("2027-03-01T00:00:00.000Z");
    expect(recipientReversalProblem(pending, new Date("2027-01-19T18:30:00.000Z"), now)).toBeNull();
    expect(recipientReversalProblem(pending, new Date("2027-01-19T18:29:59.000Z"), now)).toMatch(/before the credit note/);
    expect(recipientReversalProblem(pending, new Date("2027-03-02T00:00:00.000Z"), now)).toMatch(/future/);
    expect(recipientReversalProblem(pending, new Date("invalid"), now)).toMatch(/Enter the date/);
    expect(recipientReversalProblem({ ...pending, reversalRecordedAt: issuedAt }, now, now)).toMatch(/already recorded/);
    expect(recipientReversalProblem({ issuedAt, pendingRecipientReversal: false }, now, now)).toMatch(/doesn't wait/);
  });
});
