import { describe, expect, it } from "vitest";

import { inclusiveTaxBreakup } from "@/lib/invoice/inclusiveTaxBreakup";
import { taxHeadFor, taxSplit } from "@/lib/invoice/taxHead";

describe("taxHeadFor", () => {
  it("is CGST + SGST when the seller's state is the place of supply", () => {
    expect(taxHeadFor("09", "09")).toBe("CGST_SGST");
    expect(taxHeadFor("07", "07")).toBe("CGST_SGST");
  });

  it("is CGST + UTGST in union territories without a legislature", () => {
    for (const code of ["04", "26", "31", "35", "38"]) expect(taxHeadFor(code, code)).toBe("CGST_UTGST");
  });

  it("is IGST whenever the seller is in another state, including a UT", () => {
    expect(taxHeadFor("09", "07")).toBe("IGST");
    expect(taxHeadFor("06", "07")).toBe("IGST");
    expect(taxHeadFor("09", "04")).toBe("IGST");
  });
});

describe("taxSplit", () => {
  it("prints CGST 9% + SGST 9% for an intra-state supply", () => {
    expect(taxSplit(inclusiveTaxBreakup(2832, true), "CGST_SGST")).toEqual([
      { label: "CGST", percent: 9, amount: 216 },
      { label: "SGST", percent: 9, amount: 216 },
    ]);
  });

  it("prints UTGST instead of SGST in a UT without a legislature", () => {
    expect(taxSplit(inclusiveTaxBreakup(1180, true), "CGST_UTGST").map((part) => part.label)).toEqual(["CGST", "UTGST"]);
  });

  it("prints IGST 18% for an inter-state supply", () => {
    expect(taxSplit(inclusiveTaxBreakup(1180, false), "IGST")).toEqual([{ label: "IGST", percent: 18, amount: 180 }]);
  });
});
