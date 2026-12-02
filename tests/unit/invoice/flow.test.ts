import { describe, expect, it } from "vitest";

import { invoiceFlowStamp, isV2, v2SellerGstinProblem } from "@/lib/invoice/flow";

const studioProfile = { companyName: "QA Studio LLP", companyAddress: "Saket, New Delhi", gstin: "07aaacb1234c1zh" };
const studio = { gstOwnedBy: "STUDIO", profile: studioProfile, ownerName: "Owner" };
const nonGst = { gstOwnedBy: "ARKANET", profile: null, ownerName: "Owner" };

describe("invoiceFlowStamp", () => {
  it("stamps every new booking V2 and records the GST studio as the seller", () => {
    expect(invoiceFlowStamp(studio)).toEqual({
      invoiceFlow: "V2",
      sellerType: "STUDIO",
      sellerGstin: "07AAACB1234C1ZH",
      sellerLegalName: "QA Studio LLP",
      sellerStateCode: "07",
      sellerAddress: "Saket, New Delhi",
    });
  });

  it("records ContCave as the seller for a non-GST studio", () => {
    expect(invoiceFlowStamp(nonGst)).toEqual({
      invoiceFlow: "V2",
      sellerType: "ARKANET",
      sellerGstin: "09ACGFA5238G1ZE",
      sellerLegalName: "Arkanet Ventures LLP",
      sellerStateCode: "09",
      sellerAddress: "SN/317-A, Shanti Nagar, Lucknow, Uttar Pradesh - 226008",
    });
  });

  it("stays LEGACY when the payment has no recorded seller", () => {
    expect(invoiceFlowStamp({ ...studio, gstOwnedBy: null })).toEqual({ invoiceFlow: "LEGACY", sellerType: null });
  });

  it("never stamps a GST studio V2 under a GSTIN that fails validation, and never moves it to ContCave", () => {
    const badChecksum = { ...studio, profile: { ...studioProfile, gstin: "07AAACB1234C1Z5" } };
    const badState = { ...studio, profile: { ...studioProfile, gstin: "99AAACB1234C1Z5" } };
    expect(invoiceFlowStamp(badChecksum)).toEqual({ invoiceFlow: "LEGACY", sellerType: "STUDIO" });
    expect(invoiceFlowStamp(badState)).toEqual({ invoiceFlow: "LEGACY", sellerType: "STUDIO" });
    expect(v2SellerGstinProblem(badChecksum)).toBe("checksum");
    expect(v2SellerGstinProblem(badState)).toBe("state");
    expect(v2SellerGstinProblem(studio)).toBeNull();
    expect(v2SellerGstinProblem(nonGst)).toBeNull();
  });
});

describe("isV2", () => {
  it("treats unstamped reservations as legacy", () => {
    expect(isV2({ invoiceFlow: "V2" })).toBe(true);
    expect(isV2({ invoiceFlow: "LEGACY" })).toBe(false);
    expect(isV2({})).toBe(false);
    expect(isV2(null)).toBe(false);
  });
});
