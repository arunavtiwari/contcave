import { describe, expect, it } from "vitest";

import { computePayoutBreakdown, payoutStatementLines, principalBreakdown } from "@/lib/payout/breakdown";
import { CANCELLATION_COMMISSION, commissionCreditLimit, commissionForStatus, isFeeStatus, keptValues, ownerShareOf, principalPayout, STANDARD_COMMISSION } from "@/lib/payout/commission";

const COMPANY_GSTIN = "29ABCCA1234F1Z2";
const PAID = 2832;

function gstStudioPayout(refundedAmount: number, rule = CANCELLATION_COMMISSION, paid = PAID) {
  const values = keptValues({ amount: paid, refundedAmount }, rule);
  return computePayoutBreakdown({
    capAtCollected: true,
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

  it("caps a cancellation commission at the kept value, so a large goodwill refund after a no-show pays the studio nothing instead of a negative amount", () => {
    expect(keptValues({ amount: PAID, refundedAmount: 2532 }, CANCELLATION_COMMISSION)).toEqual({ kept: 300, keptValue: 254.24, commissionBase: 1271.2 });
    expect(nonGstPayout(2532)).toBe(0);
    expect(gstStudioPayout(2532)).toMatchObject({ commission: 252.95, commissionGst: 45.53, tcs: 1.27, tds: 0.25, payout: 0 });
    expect(nonGstPayout(1416)).toBe(720);
    expect(commissionForStatus("NO_SHOW")).toBe(CANCELLATION_COMMISSION);
    expect(commissionForStatus("PARTIALLY_REFUNDED")).toBe(CANCELLATION_COMMISSION);
    expect(commissionForStatus("COMPLETED")).toBe(STANDARD_COMMISSION);
  });

  it("reduces commission first when a ₹10,000 no-show keeps only ₹1,000, so the statement adds up to the kept amount and pays nothing", () => {
    const breakdown = gstStudioPayout(9000, CANCELLATION_COMMISSION, 10_000);
    expect(breakdown).toMatchObject({ collected: 1000, baseValue: 847.46, customerGst: 152.54, commission: 843.14, commissionGst: 151.77, tcs: 4.24, tds: 0.85, payout: 0, contcaveKeeps: 843.14, gstWeRemit: 151.77 });
    expect(Math.round((breakdown.commission + breakdown.commissionGst + breakdown.tcs + breakdown.tds) * 100)).toBe(100_000);
    expect(Math.round(payoutStatementLines(breakdown).reduce((sum, line) => sum + line.amount, 0) * 100)).toBe(0);
    expect(payoutStatementLines(breakdown)[2]).toEqual({ label: "Commission 20% of Rs. 4215.70", amount: -843.14 });
  });

  it("leaves deductions that fit the kept amount unchanged", () => {
    expect(gstStudioPayout(1416)).toMatchObject({ commission: 480, commissionBase: 2400, payout: 842.4 });
  });

  it("names the base of a cancellation commission on the payout statement", () => {
    expect(payoutStatementLines(gstStudioPayout(1416))[2]).toEqual({ label: "Commission 20% of Rs. 2400.00", amount: -480 });
    expect(payoutStatementLines(gstStudioPayout(0, STANDARD_COMMISSION))[2]).toEqual({ label: "Commission 12%", amount: -288 });
  });
});

describe("commissionCreditLimit", () => {
  it("is what the order has left after refunds and the payout's own net, never negative", () => {
    expect(commissionCreditLimit({ amount: 2832, refundedAmount: null }, 2477.76)).toBe(354.24);
    expect(commissionCreditLimit({ amount: 2832, refundedAmount: 1416 }, 1238.88)).toBe(177.12);
    expect(commissionCreditLimit({ amount: 2832, refundedAmount: 2832 }, 0)).toBe(0);
    expect(commissionCreditLimit({ amount: 2832, refundedAmount: 2000 }, 900)).toBe(0);
  });
});

describe("ownerShareOf and isFeeStatus", () => {
  it("takes the recorded payout percent, 88% when none is recorded, to the paisa", () => {
    expect(ownerShareOf({ amount: 2832, payoutPercentToOwner: null })).toBe(2492.16);
    expect(ownerShareOf({ amount: 1000, payoutPercentToOwner: 80 })).toBe(800);
    expect(ownerShareOf({ amount: 100.5, payoutPercentToOwner: 88 })).toBe(88.44);
  });

  it("treats no-shows and cancellations that kept a fee as fee statuses", () => {
    expect(["NO_SHOW", "CANCELLED", "PARTIALLY_REFUNDED"].every(isFeeStatus)).toBe(true);
    expect(isFeeStatus("COMPLETED")).toBe(false);
    expect(isFeeStatus("REFUNDED")).toBe(false);
  });
});

describe("principalBreakdown (V2 non-GST studio, plan 5.1)", () => {
  const breakdownFor = (refundedAmount: number, rule = STANDARD_COMMISSION) => {
    const values = keptValues({ amount: PAID, refundedAmount }, rule);
    return { values, breakdown: principalBreakdown({ baseValue: values.keptValue, collected: values.kept, commissionBase: values.commissionBase, commissionPct: rule.pct, propertyStateCode: "29" }) };
  };

  it("pays the 88% share with no TDS, the same amount as the online payout", () => {
    const { values, breakdown } = breakdownFor(0);
    expect(breakdown).toMatchObject({ model: "B_PRINCIPAL", taxKind: "IGST", collected: 2832, customerGst: 432, studioAmount: 2112, payout: 2112, tds: 0, contcaveKeeps: 288, gstWeRemit: 432 });
    expect(breakdown.payout).toBe(principalPayout(values, STANDARD_COMMISSION));
  });

  it("pays 30% of the booking value on a 24-72 hour cancellation (plan 5.2)", () => {
    const { values, breakdown } = breakdownFor(1416, CANCELLATION_COMMISSION);
    expect(breakdown).toMatchObject({ baseValue: 1200, payout: 720, contcaveKeeps: 480 });
    expect(breakdown.payout).toBe(principalPayout(values, CANCELLATION_COMMISSION));
  });
});
