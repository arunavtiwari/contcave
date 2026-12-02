import { describe, expect, it } from "vitest";

import { customerBilling, hasInvoiceRecipient, v2CustomerParty, withInvoiceRecipient } from "@/lib/invoice/customerSnapshot";
import { offlineBookingNeedsRecipientAddress } from "@/schemas/offlineBooking";

const user = { name: "Account Name", email: "guest@example.com" };
const business = { id: "b1", companyName: "Acme Pvt Ltd", gstin: "27AAACA1234A1ZK", billingAddress: "Andheri, Mumbai 400053" };

describe("v2CustomerParty", () => {
  it("prints the individual's state from the checkout snapshot", () => {
    expect(v2CustomerParty({ billingSnapshot: { customerStateCode: "07" }, billingDetail: null }, user)).toEqual({
      name: "Account Name",
      email: "guest@example.com",
      stateLabel: "Delhi (07)",
    });
  });

  it("prints the name and address given from ₹50,000 as the buyer", () => {
    const snapshot = { customerStateCode: "09", customerName: "Priya Sharma", customerAddress: "12 Hazratganj, Lucknow 226001" };
    expect(v2CustomerParty({ billingSnapshot: snapshot, billingDetail: null }, user)).toEqual({
      name: "Priya Sharma",
      address: "12 Hazratganj, Lucknow 226001",
      email: "guest@example.com",
      stateLabel: "Uttar Pradesh (09)",
    });
  });

  it("takes a business buyer's state from its GSTIN", () => {
    const party = v2CustomerParty({ billingSnapshot: { ...business, customerStateCode: "07" }, billingDetail: null }, user);
    expect(party).toMatchObject({ name: "Acme Pvt Ltd", gstin: business.gstin, address: business.billingAddress, stateLabel: "Maharashtra (27)" });
  });

  it("omits the state when none was recorded", () => {
    expect(v2CustomerParty({ billingSnapshot: null, billingDetail: null }, user).stateLabel).toBeNull();
  });
});

describe("customerBilling", () => {
  it("still reads only business details for legacy invoices", () => {
    expect(customerBilling({ billingSnapshot: { customerStateCode: "07", customerAddress: "12 Hazratganj, Lucknow" }, billingDetail: null })).toBeNull();
    expect(customerBilling({ billingSnapshot: { ...business, customerStateCode: "27" }, billingDetail: null })).toEqual(business);
  });
});

describe("invoice recipient on extensions", () => {
  it("is already named by a business or an address", () => {
    expect(hasInvoiceRecipient({ billingSnapshot: { customerStateCode: "07" }, billingDetail: null })).toBe(false);
    expect(hasInvoiceRecipient({ billingSnapshot: { customerAddress: "12 Hazratganj, Lucknow" }, billingDetail: null })).toBe(true);
    expect(hasInvoiceRecipient({ billingSnapshot: null, billingDetail: business })).toBe(true);
  });

  it("adds the name and address without losing the checkout snapshot", () => {
    expect(withInvoiceRecipient({ customerStateCode: "07" }, { customerName: "Priya", customerAddress: "12 Hazratganj, Lucknow" })).toEqual({
      customerStateCode: "07",
      customerName: "Priya",
      customerAddress: "12 Hazratganj, Lucknow",
    });
  });
});

describe("offlineBookingNeedsRecipientAddress", () => {
  it("applies ₹50,000 to the GST-inclusive total of an unregistered customer's booking", () => {
    expect(offlineBookingNeedsRecipientAddress({ price: 42_372 })).toBe(false);
    expect(offlineBookingNeedsRecipientAddress({ price: 42_373 })).toBe(true);
    expect(offlineBookingNeedsRecipientAddress({ price: 60_000, customerGst: business.gstin })).toBe(false);
  });
});
