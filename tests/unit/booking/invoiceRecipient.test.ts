import { describe, expect, it } from "vitest";

import { gstinStateCode, RECIPIENT_ADDRESS_THRESHOLD, requiresRecipientAddress } from "@/lib/booking/invoiceRecipient";
import { billingProfileSchema, businessBillingSchema, GSTIN_STATE_MISMATCH, gstStateCodeSchema } from "@/schemas/billing";
import { processPaymentSchema } from "@/schemas/cashfree";
import { createAdminOfflineBookingSchema } from "@/schemas/offlineBooking";

const business = {
  companyName: "Acme Studios Pvt Ltd",
  gstin: "27AAAAA0000A1Z2",
  billingAddress: "12 Linking Road, Bandra West, Mumbai",
  stateCode: "27",
};

describe("requiresRecipientAddress", () => {
  it("starts at exactly ₹50,000 for individual customers", () => {
    expect(RECIPIENT_ADDRESS_THRESHOLD).toBe(50_000);
    expect(requiresRecipientAddress(49_999.99, false)).toBe(false);
    expect(requiresRecipientAddress(50_000, false)).toBe(true);
    expect(requiresRecipientAddress(1_20_000, false)).toBe(true);
  });

  it("never applies to business customers, whose GSTIN details cover the invoice", () => {
    expect(requiresRecipientAddress(2_00_000, true)).toBe(false);
  });
});

describe("state codes", () => {
  it("accepts GST state codes only", () => {
    expect(gstStateCodeSchema().safeParse("07").success).toBe(true);
    expect(gstStateCodeSchema().safeParse("25").success).toBe(false);
    expect(gstStateCodeSchema().safeParse("").error?.issues[0]?.message).toBe("Select your state");
  });

  it("reads the state from a GSTIN", () => {
    expect(gstinStateCode(" 07AAAAA0000A1Z4")).toBe("07");
  });

  it("requires a business profile's state to match its GSTIN", () => {
    expect(businessBillingSchema.safeParse(business).success).toBe(true);
    expect(businessBillingSchema.safeParse({ ...business, gstin: "27AAAAA0000A1Z3" }).error?.issues[0]?.message).toBe("GSTIN check digit doesn't match; check it for a typo");
    const mismatch = businessBillingSchema.safeParse({ ...business, stateCode: "07" });
    expect(mismatch.error?.issues[0]?.message).toBe(GSTIN_STATE_MISMATCH);
    expect(billingProfileSchema.safeParse({ ...business, stateCode: undefined }).success).toBe(false);
  });
});

describe("processPaymentSchema", () => {
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const payment = {
    listingId: "a".repeat(24),
    startDate: today,
    startTime: "10:00 AM",
    endTime: "12:00 PM",
    totalPrice: 1000,
    customerStateCode: "09",
  };

  it("requires the customer's state", () => {
    expect(processPaymentSchema.safeParse(payment).success).toBe(true);
    expect(processPaymentSchema.safeParse({ ...payment, customerStateCode: undefined }).success).toBe(false);
  });

  it("rejects a short address and a guest GSTIN from another state", () => {
    expect(processPaymentSchema.safeParse({ ...payment, customerAddress: "Delhi" }).success).toBe(false);
    expect(processPaymentSchema.safeParse({ ...payment, guestBilling: { ...business, stateCode: "09" } }).success).toBe(false);
    expect(processPaymentSchema.safeParse({ ...payment, guestBilling: business }).success).toBe(true);
  });
});

describe("createAdminOfflineBookingSchema customer state", () => {
  const offline = {
    listingId: "a".repeat(24),
    bookingDate: "2026-12-10",
    startTime: "10:00 AM",
    endTime: "02:00 PM",
    bookingType: "HOURLY" as const,
    setIds: [],
    hoursBooked: 4,
    price: 4000,
    paymentMadeVia: "Cash",
    paymentTerms: "Paid in full",
    commissionPercent: 12,
    nonGstModel: "principal" as const,
    studioHasNoPan: true,
    customerStateCode: "07",
  };

  it("carries the customer's state to the server input", () => {
    expect(createAdminOfflineBookingSchema.parse(offline).customerStateCode).toBe("07");
    expect(createAdminOfflineBookingSchema.safeParse({ ...offline, customerStateCode: "" }).success).toBe(false);
  });

  it("requires the state to match a customer GSTIN", () => {
    const result = createAdminOfflineBookingSchema.safeParse({ ...offline, customerGst: "27AAAAA0000A1Z2" });
    expect(result.error?.issues[0]?.message).toBe(GSTIN_STATE_MISMATCH);
  });

  it("checks customer and studio GSTINs with the shared GSTIN rules, check digit included", () => {
    const customer = createAdminOfflineBookingSchema.safeParse({ ...offline, customerGst: "07aaaaa0000a1z5" });
    expect(customer.error?.issues[0]?.message).toBe("Customer GSTIN check digit doesn't match; check it for a typo");
    const studio = createAdminOfflineBookingSchema.safeParse({ ...offline, studioGst: "99AAAAA0000A1Z4" });
    expect(studio.error?.issues[0]?.message).toBe("Studio GSTIN has an invalid state code");
    expect(createAdminOfflineBookingSchema.parse({ ...offline, customerGst: "07aaaaa0000a1z4" }).customerGst).toBe("07AAAAA0000A1Z4");
  });
});
