import { describe, expect, it } from "vitest";

import { CONTCAVE_SELLER_CODE, documentSeries, formatDocumentNumber } from "@/lib/invoice/documentNumber";
import { getFinancialYear } from "@/lib/invoice/financialYear";

describe("documentSeries", () => {
  it("keeps today's tax invoice series: CC for ContCave, ST plus the code for a studio", () => {
    expect(documentSeries("TAX_INVOICE", CONTCAVE_SELLER_CODE)).toBe("CC");
    expect(documentSeries("TAX_INVOICE", "AB12")).toBe("STAB12");
  });

  it("prefixes every other document kind with its own letters and the seller code", () => {
    expect(documentSeries("RECEIPT_VOUCHER", "AB12")).toBe("RVAB12");
    expect(documentSeries("REFUND_VOUCHER", "AB12")).toBe("RFAB12");
    expect(documentSeries("CREDIT_NOTE", "AB12")).toBe("CNAB12");
    expect(documentSeries("SUPPLEMENTARY_INVOICE", "AB12")).toBe("SIAB12");
    expect(documentSeries("DAMAGE_RECEIPT", "AB12")).toBe("DRAB12");
    expect(documentSeries("RECEIPT_VOUCHER", CONTCAVE_SELLER_CODE)).toBe("RVCC");
  });
});

describe("formatDocumentNumber", () => {
  it("prints series, financial year and a sequence of at least three digits", () => {
    expect(formatDocumentNumber("STAB12", "2026-27", 1)).toBe("STAB12-2627-001");
    expect(formatDocumentNumber("RVCC", "2026-27", 1234)).toBe("RVCC-2627-1234");
  });

  it("keeps counting across financial years instead of restarting at 1", () => {
    const march = getFinancialYear(new Date("2027-03-31T18:00:00+05:30"));
    const april = getFinancialYear(new Date("2027-04-01T00:30:00+05:30"));
    expect([march, april]).toEqual(["2026-27", "2027-28"]);
    expect(formatDocumentNumber("STAB12", march, 41)).toBe("STAB12-2627-041");
    expect(formatDocumentNumber("STAB12", april, 42)).toBe("STAB12-2728-042");
  });

  it("drops the dashes one at a time once a counter outgrows 16 characters", () => {
    expect(formatDocumentNumber("STAB12", "2026-27", 9999)).toBe("STAB12-2627-9999");
    expect(formatDocumentNumber("STAB12", "2026-27", 10000)).toBe("STAB122627-10000");
    expect(formatDocumentNumber("STAB12", "2026-27", 99999)).toBe("STAB122627-99999");
    expect(formatDocumentNumber("STAB12", "2026-27", 100000)).toBe("STAB122627100000");
    expect(formatDocumentNumber("STAB12", "2026-27", 999999)).toBe("STAB122627999999");
    expect(formatDocumentNumber("RVCC", "2026-27", 100000)).toBe("RVCC-2627-100000");
  });

  it("leaves every number the dashed format could already print exactly as it was", () => {
    const legacy = (series: string, sequence: number) => `${series}-2627-${String(sequence).padStart(3, "0")}`;
    const sequences = Array.from({ length: 10_000 }, (_, index) => index + 1).concat([99_999, 100_000, 999_999]);
    for (const series of ["CC", "CCM", "RVCC", "STAB12", "RVAB12", "CNSTUDIO12"]) {
      for (const sequence of sequences) {
        const before = legacy(series, sequence);
        if (before.length <= 16) expect(formatDocumentNumber(series, "2026-27", sequence)).toBe(before);
      }
    }
  });

  it("refuses numbers longer than 16 characters even without dashes", () => {
    expect(() => formatDocumentNumber("STAB12", "2026-27", 1000000)).toThrow(/exceeds 16/);
  });

  it("refuses characters GST numbering does not allow and invalid sequences", () => {
    expect(() => formatDocumentNumber("ST_A", "2026-27", 1)).toThrow(/capital letters/);
    expect(() => formatDocumentNumber("STAB12", "2026-27", 0)).toThrow(/invalid/);
  });
});
