import { describe, expect, it } from "vitest";

import { financialYearRange, financialYearStart, getFinancialYear } from "@/lib/invoice/financialYear";

const ist = (local: string) => new Date(`${local}+05:30`);

describe("financialYearStart", () => {
  it("is midnight on 1 April IST of the financial year containing the date", () => {
    expect(financialYearStart(ist("2026-12-02T10:00:00"))).toEqual(ist("2026-04-01T00:00:00"));
    expect(financialYearStart(ist("2027-03-31T23:59:59"))).toEqual(ist("2026-04-01T00:00:00"));
    expect(financialYearStart(ist("2027-04-01T00:00:00"))).toEqual(ist("2027-04-01T00:00:00"));
  });

  it("agrees with getFinancialYear at the IST boundary", () => {
    const boundary = ist("2027-04-01T00:00:00");
    expect(getFinancialYear(new Date(boundary.getTime() - 1))).toBe("2026-27");
    expect(getFinancialYear(boundary)).toBe("2027-28");
  });
});

describe("financialYearRange", () => {
  it("runs from 1 April IST of the year up to, not including, 1 April IST of the next", () => {
    expect(financialYearRange("2026-27")).toEqual({ gte: ist("2026-04-01T00:00:00"), lt: ist("2027-04-01T00:00:00") });
    expect(financialYearRange("2099-00")).toEqual({ gte: ist("2099-04-01T00:00:00"), lt: ist("2100-04-01T00:00:00") });
  });

  it("contains exactly the dates getFinancialYear puts in that year", () => {
    const { gte, lt } = financialYearRange("2026-27");
    expect(getFinancialYear(gte)).toBe("2026-27");
    expect(getFinancialYear(new Date(lt.getTime() - 1))).toBe("2026-27");
    expect(getFinancialYear(lt)).toBe("2027-28");
  });

  it("refuses malformed or non-consecutive years", () => {
    expect(() => financialYearRange("2026-28")).toThrow(/invalid/);
    expect(() => financialYearRange("2026")).toThrow(/invalid/);
    expect(() => financialYearRange("26-27")).toThrow(/invalid/);
  });
});
