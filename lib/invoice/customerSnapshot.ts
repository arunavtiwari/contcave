import type { Prisma } from "@prisma/client";

import { gstStateLabel, isValidGstStateCode } from "@/constants/gstStateCodes";
import { gstinStateCode } from "@/lib/booking/invoiceRecipient";
import { deliverableEmail } from "@/lib/email/placeholder";

import type { InvoiceParty } from "./pdfBlob";

type CustomerBilling = { id?: string; companyName: string; gstin: string; billingAddress: string };

type BookingBilling = { billingSnapshot: Prisma.JsonValue | null; billingDetail: CustomerBilling | null };

type Customer = { name: string | null; email: string | null };

function snapshotRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

const trimmed = (value: unknown) => (typeof value === "string" ? value.trim() : "");

function parseBillingSnapshot(value: Prisma.JsonValue | null | undefined): CustomerBilling | null {
  const snapshot = snapshotRecord(value);
  if (!snapshot) return null;
  const companyName = trimmed(snapshot.companyName);
  const gstin = trimmed(snapshot.gstin).toUpperCase();
  const billingAddress = trimmed(snapshot.billingAddress);
  const id = typeof snapshot.id === "string" ? snapshot.id : undefined;
  if (!companyName || !gstin || !billingAddress) return null;
  return { id, companyName, gstin, billingAddress };
}

/** The business details the customer chose at checkout, snapshotted on the booking. */
export function customerBilling(reservation: BookingBilling) {
  return parseBillingSnapshot(reservation.billingSnapshot) || reservation.billingDetail || null;
}

export function customerParty(billing: CustomerBilling | null, user: Customer): InvoiceParty {
  const email = deliverableEmail(user.email);
  return billing
    ? { name: billing.companyName, legalName: billing.companyName, address: billing.billingAddress, gstin: billing.gstin, email }
    : { name: user.name || email || "Customer", email };
}

/** V2 buyer: the business if one was chosen, else the name and address given from ₹50,000 (Rule 46(e)), else the account; plus the customer's state (Rule 46 proviso for ECO supplies). */
export function v2CustomerParty(reservation: BookingBilling, user: Customer): InvoiceParty {
  const billing = customerBilling(reservation);
  const snapshot = snapshotRecord(reservation.billingSnapshot);
  const stateCode = billing ? gstinStateCode(billing.gstin) : trimmed(snapshot?.customerStateCode);
  const stateLabel = isValidGstStateCode(stateCode) ? gstStateLabel(stateCode) : null;
  const customerName = trimmed(snapshot?.customerName);
  const customerAddress = trimmed(snapshot?.customerAddress);
  if (billing || !customerAddress) return { ...customerParty(billing, user), stateLabel };
  const email = deliverableEmail(user.email);
  return { name: customerName || user.name || email || "Customer", address: customerAddress, email, stateLabel };
}

/** A booking already names its invoice recipient through a business GSTIN or a name and address. */
export function hasInvoiceRecipient(reservation: BookingBilling) {
  return Boolean(customerBilling(reservation) || trimmed(snapshotRecord(reservation.billingSnapshot)?.customerAddress));
}

/** The snapshot with the customer's name and address added, keeping everything recorded at checkout. */
export function withInvoiceRecipient(billingSnapshot: Prisma.JsonValue | null, recipient: { customerName: string; customerAddress: string }) {
  return { ...snapshotRecord(billingSnapshot), ...recipient } as Prisma.InputJsonObject;
}
