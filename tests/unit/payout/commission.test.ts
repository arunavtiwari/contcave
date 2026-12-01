import { describe, expect, it } from "vitest";

import { computePayoutBreakdown, payoutStatementLines } from "@/lib/payout/breakdown";
import { CANCELLATION_COMMISSION, keptValues, principalPayout, STANDARD_COMMISSION } from "@/lib/payout/commission";

const COMPANY_GSTIN = "29ABCCA1234F1Z5";
const PAID = 2832;

function gstStudioPayout(refundedAmount: number, rule = CANCELLATION_COMMISSION) {
  const values = keptValues({ amount: PAID, refundedAmount }, rule);
  return computePayoutBreakdown({
    baseValue: values.keptValue,
    collected: values.kept,
    commissionBase: values.commissionBase,
    commissionPct: rule.pct,
    studioGstin: COMPANY_GSTIN,
    propertyStateCode: "29",
  });
}

const nonGstPayout = (refundedAmount: number, rule = CANCELLATION_COMMISSION) => principalPayout(keptValues({ amount: PAID, refundedAmount }, rule), rule);

describe("cancellation payouts on a ₹2,400 booking (plan sections 5.2 and 5.3)", () => {
  it("24–72 hours: the GST studio gets 842.40 from the ₹1,416 kept", () => {
    expect(gstStudioPayout(1416)).toMatchObject({
      collected: 1416,
      baseValue: 1200,
      customerGst: 216,
      commissionBase: 2400,
      commission: 480,
      commissionGst: 86.4,
      tcs: 6,
      tds: 1.2,
      payout: 842.4,
    });
  });

  it("24–72 hours: the non-GST studio gets 30% of the booking value, with no deductions yet", () => {
    expect(nonGstPayout(1416)).toBe(720);
  });

  it("under 24 hours or no-show: the GST studio gets 2,251.20 and the non-GST studio 1,920", () => {
    expect(gstStudioPayout(0)).toMatchObject({ collected: 2832, commission: 480, commissionGst: 86.4, tcs: 12, tds: 2.4, payout: 2251.2 });
    expect(nonGstPayout(0)).toBe(1920);
  });

  it("keeps the normal 12% on what the customer kept after a goodwill refund", () => {
    expect(gstStudioPayout(0, STANDARD_COMMISSION).payout).toBe(2477.76);
    expect(nonGstPayout(0, STANDARD_COMMISSION)).toBe(2112);
    expect(nonGstPayout(1180, STANDARD_COMMISSION)).toBe(1232);
  });

  it("names the base of a cancellation commission on the payout statement", () => {
    expect(payoutStatementLines(gstStudioPayout(1416))[2]).toEqual({ label: "Commission 20% of Rs. 2400.00", amount: -480 });
    expect(payoutStatementLines(gstStudioPayout(0, STANDARD_COMMISSION))[2]).toEqual({ label: "Commission 12%", amount: -288 });
  });
});
