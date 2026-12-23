import type { InvoiceDocumentType, InvoiceFlow, Prisma } from "@prisma/client";

import { gstStateLabel, isValidGstStateCode } from "@/constants/gstStateCodes";
import { settledReservationWhere } from "@/lib/reservation/status";

/** Monthly documents on bookings from before V2, whichever studio sold them. */
export const LEGACY_MONTHLY_INVOICE_TYPES = ["OWNER_MONTHLY_COMMISSION_INVOICE", "OWNER_MONTHLY_BILL_OF_SUPPLY"] as const;
export type LegacyMonthlyInvoiceType = (typeof LEGACY_MONTHLY_INVOICE_TYPES)[number];

export const OWNER_MONTHLY_INVOICE_TYPES = [...LEGACY_MONTHLY_INVOICE_TYPES, "OWNER_MONTHLY_SELF_INVOICE"] as const;
export type OwnerMonthlyInvoiceType = (typeof OWNER_MONTHLY_INVOICE_TYPES)[number];

export type MonthlyPeriod = { periodStart: Date; periodEnd: Date };

export const monthlyBillableReservationWhere = (period: MonthlyPeriod) => ({
    markedForDeletion: false,
    AND: [settledReservationWhere],
    startDate: { gte: period.periodStart, lte: period.periodEnd },
}) satisfies Prisma.ReservationWhereInput;

export const monthlyInvoiceTypeFor = (gstOwnedBy: string | null): LegacyMonthlyInvoiceType =>
    gstOwnedBy === "STUDIO" ? "OWNER_MONTHLY_COMMISSION_INVOICE" : "OWNER_MONTHLY_BILL_OF_SUPPLY";

type LegacyMonthlyPayment = { gstOwnedBy: string | null; reservation: { invoiceFlow: InvoiceFlow | null } | null };

/** The legacy monthly document a payment goes on; V2 bookings are on the V2 commission invoice or self-invoice instead. */
export function legacyMonthlyDocumentFor(txn: LegacyMonthlyPayment): LegacyMonthlyInvoiceType | null {
    if (txn.reservation?.invoiceFlow === "V2") return null;
    return monthlyInvoiceTypeFor(txn.gstOwnedBy);
}

/** IGST s.12(3): renting a studio is supplied where the property is, so a bill of supply names each studio's state, falling back to the owner's location when none is recorded. */
export function billOfSupplyPlaceOfSupply(propertyStateCodes: Array<string | null | undefined>, fallback: string) {
    const codes = [...new Set(propertyStateCodes.filter((code): code is string => isValidGstStateCode(code)))].sort();
    return codes.length ? codes.map(gstStateLabel).join(", ") : fallback;
}

/** Customer documents that make a V2 booking count on its owner's commission invoice or self-invoice for the month they are issued in. */
const BOOKING_COUNTED_BY: InvoiceDocumentType[] = ["CUSTOMER_STUDIO_TAX_INVOICE", "CUSTOMER_ARKANET_TAX_INVOICE", "SUPPLEMENTARY_INVOICE", "CREDIT_NOTE"];

export const v2BookingWhere = {
    invoiceFlow: "V2",
    markedForDeletion: false,
} satisfies Prisma.ReservationWhereInput;

/** A booking counts in the month its final, cancellation-fee or no-show invoice, supplementary invoice or credit note is issued, not when it starts. */
export const bookingCountedWhere = (period: MonthlyPeriod) => ({
    documentType: { in: BOOKING_COUNTED_BY },
    recipientType: "CUSTOMER",
    issuedAt: { gte: period.periodStart, lte: period.periodEnd },
}) satisfies Prisma.InvoiceWhereInput;
