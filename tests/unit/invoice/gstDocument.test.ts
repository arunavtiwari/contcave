import { describe, expect, it } from "vitest";

import { assertLegacyGstin, assertValidGstin } from "@/lib/invoice/gstDocument";

const WRONG_CHECK_CHARACTER = "27AAPFU0939F1ZW";

describe("GSTIN asserts for documents", () => {
  it("rejects a wrong check character on V2 documents", () => {
    expect(() => assertValidGstin(WRONG_CHECK_CHARACTER, "Studio")).toThrow(/Studio GSTIN check digit/);
    expect(assertValidGstin(" 27aapfu0939f1zv ", "Studio")).toBe("27AAPFU0939F1ZV");
  });

  it("keeps the legacy format and state check, so legacy studio and commission invoices still issue", () => {
    expect(assertLegacyGstin(WRONG_CHECK_CHARACTER, "Studio owner")).toBe(WRONG_CHECK_CHARACTER);
    expect(() => assertLegacyGstin("99AAPFU0939F1ZV", "Studio owner")).toThrow("Studio owner GSTIN has an invalid state code");
    expect(() => assertLegacyGstin("", "Studio")).toThrow("Studio GSTIN is missing or malformed");
  });
});
