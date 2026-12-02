import { describe, expect, it } from "vitest";

import { gstinCheckCharacter, gstinProblem, isValidGstin, legacyGstinProblem, normalizeGstin } from "@/lib/invoice/gstin";

describe("GSTIN validation (plan section 10)", () => {
  it("accepts real GSTINs, including ContCave's own, with spaces or lower case", () => {
    expect(isValidGstin("09ACGFA5238G1ZE")).toBe(true);
    expect(isValidGstin("27AAPFU0939F1ZV")).toBe(true);
    expect(isValidGstin(" 27aapfu0939f1zv ")).toBe(true);
    expect(normalizeGstin(" 27aapfu 0939f1zv ")).toBe("27AAPFU0939F1ZV");
  });

  it("computes the check character from the first 14 characters", () => {
    expect(gstinCheckCharacter("09ACGFA5238G1Z")).toBe("E");
    expect(gstinCheckCharacter("27AAPFU0939F1Z")).toBe("V");
  });

  it("names why a GSTIN is invalid: format, state code or checksum", () => {
    expect(gstinProblem(null)).toBe("format");
    expect(gstinProblem("27AAPFU0939F1Z")).toBe("format");
    expect(gstinProblem("27AAPFU0939F0ZV")).toBe("format");
    expect(gstinProblem("99AAPFU0939F1ZV")).toBe("state");
    expect(gstinProblem("27AAPFU0939F1ZW")).toBe("checksum");
    expect(gstinProblem("27AAPFU0939F1ZV")).toBeNull();
  });

  it("keeps the legacy check to format and state code, so stored GSTINs with a wrong check character still pass", () => {
    expect(legacyGstinProblem("27AAPFU0939F1ZW")).toBeNull();
    expect(legacyGstinProblem("27AAPFU0939F1Z")).toBe("format");
    expect(legacyGstinProblem("99AAPFU0939F1ZV")).toBe("state");
  });
});
