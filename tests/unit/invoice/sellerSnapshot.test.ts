import { describe, expect, it } from "vitest";

import { recordedSeller, sellerSnapshot } from "@/lib/invoice/sellerSnapshot";

describe("sellerSnapshot", () => {
  it("falls back to the owner's name and leaves the address for the studio's when the profile has none", () => {
    expect(sellerSnapshot("STUDIO", { companyName: " ", companyAddress: null, gstin: " 07aaacb1234c1zh " }, "Asha")).toEqual({
      sellerGstin: "07AAACB1234C1ZH",
      sellerLegalName: "Asha",
      sellerStateCode: "07",
      sellerAddress: null,
    });
  });
});

describe("recordedSeller", () => {
  const booking = {
    sellerType: "STUDIO" as const,
    sellerGstin: "07AAACB1234C1ZH",
    sellerLegalName: "QA Studio LLP",
    sellerStateCode: "07",
    sellerAddress: null,
  };

  it("reads the seller fixed at the first payment", () => {
    expect(recordedSeller(booking)).toEqual({ type: "STUDIO", gstin: "07AAACB1234C1ZH", legalName: "QA Studio LLP", stateCode: "07", address: null });
  });

  it("refuses a V2 booking whose seller was never recorded instead of reading the owner's current profile", () => {
    expect(() => recordedSeller({ ...booking, sellerGstin: null })).toThrow(/no recorded seller/);
    expect(() => recordedSeller({ sellerType: "ARKANET" })).toThrow(/no recorded seller/);
  });
});
