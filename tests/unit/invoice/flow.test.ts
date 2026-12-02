import { describe, expect, it } from "vitest";

import { invoiceFlowStamp, isV2, parseGoLiveAt, v2SellerGstinProblem } from "@/lib/invoice/flow";

const goLive = new Date("2027-01-01T00:00:00+05:30");
const studioProfile = { companyName: "QA Studio LLP", companyAddress: "Saket, New Delhi", gstin: "07aaacb1234c1zh" };
const studio = { gstOwnedBy: "STUDIO", profile: studioProfile, ownerName: "Owner" };
const nonGst = { gstOwnedBy: "ARKANET", profile: null, ownerName: "Owner" };

describe("parseGoLiveAt", () => {
  it("reads an ISO instant and treats unset or invalid values as never", () => {
    expect(parseGoLiveAt("2027-01-01T00:00:00+05:30")?.toISOString()).toBe("2026-12-31T18:30:00.000Z");
    expect(parseGoLiveAt(undefined)).toBeNull();
    expect(parseGoLiveAt("  ")).toBeNull();
    expect(parseGoLiveAt("next month")).toBeNull();
  });
});

describe("invoiceFlowStamp", () => {
  it("stamps V2 at or after go-live and records the GST studio as the seller", () => {
    expect(invoiceFlowStamp(studio, goLive, goLive)).toEqual({
      invoiceFlow: "V2",
      sellerType: "STUDIO",
      sellerGstin: "07AAACB1234C1ZH",
      sellerLegalName: "QA Studio LLP",
      sellerStateCode: "07",
      sellerAddress: "Saket, New Delhi",
    });
  });

  it("records ContCave as the seller for a non-GST studio", () => {
    expect(invoiceFlowStamp(nonGst, new Date("2027-02-01"), goLive)).toEqual({
      invoiceFlow: "V2",
      sellerType: "ARKANET",
      sellerGstin: "09ACGFA5238G1ZE",
      sellerLegalName: "Arkanet Ventures LLP",
      sellerStateCode: "09",
      sellerAddress: "SN/317-A, Shanti Nagar, Lucknow, Uttar Pradesh - 226008",
    });
  });

  it("stamps LEGACY with no seller snapshot before go-live or when go-live is not set", () => {
    expect(invoiceFlowStamp(studio, new Date(goLive.getTime() - 1), goLive)).toEqual({ invoiceFlow: "LEGACY", sellerType: "STUDIO" });
    expect(invoiceFlowStamp(studio, new Date("2030-01-01"), null)).toEqual({ invoiceFlow: "LEGACY", sellerType: "STUDIO" });
  });

  it("stays LEGACY when the payment has no recorded seller", () => {
    expect(invoiceFlowStamp({ ...studio, gstOwnedBy: null }, new Date("2027-02-01"), goLive)).toEqual({ invoiceFlow: "LEGACY", sellerType: null });
  });

  it("never stamps a GST studio V2 under a GSTIN that fails validation, and never moves it to ContCave", () => {
    const badChecksum = { ...studio, profile: { ...studioProfile, gstin: "07AAACB1234C1Z5" } };
    const badState = { ...studio, profile: { ...studioProfile, gstin: "99AAACB1234C1Z5" } };
    expect(invoiceFlowStamp(badChecksum, goLive, goLive)).toEqual({ invoiceFlow: "LEGACY", sellerType: "STUDIO" });
    expect(v2SellerGstinProblem(badChecksum, goLive, goLive)).toBe("checksum");
    expect(v2SellerGstinProblem(badState, goLive, goLive)).toBe("state");
    expect(v2SellerGstinProblem(studio, goLive, goLive)).toBeNull();
    expect(v2SellerGstinProblem(badChecksum, new Date(goLive.getTime() - 1), goLive)).toBeNull();
    expect(v2SellerGstinProblem(nonGst, goLive, goLive)).toBeNull();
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
