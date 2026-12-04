import type { InvoiceDocumentType, InvoiceFlow, Prisma, SellerType } from "@prisma/client";

import { gstStateLabel, isValidGstStateCode } from "@/constants/gstStateCodes";
import { settledReservationWhere } from "@/lib/reservation/status";

export const OWNER_MONTHLY_INVOICE_TYPES = ["OWNER_MONTHLY_COMMISSION_INVOICE", "OWNER_MONTHLY_BILL_OF_SUPPLY"] as const;
export type OwnerMonthlyInvoiceType = (typeof OWNER_MONTHLY_INVOICE_TYPES)[number];

export type MonthlyPeriod = { periodStart: Date; periodEnd: Date };

export const monthlyBillableReservationWhere = (period: MonthlyPeriod) => ({
    markedForDeletion: false,
    AND: [settledReservationWhere],
    startDate: { gte: period.periodStart, lte: period.periodEnd },
}) satisfies Prisma.ReservationWhereInput;

export const monthlyInvoiceTypeFor = (gstOwnedBy: string | null): OwnerMonthlyInvoiceType =>
    gstOwnedBy === "STUDIO" ? "OWNER_MONTHLY_COMMISSION_INVOICE" : "OWNER_MONTHLY_BILL_OF_SUPPLY";

type LegacyMonthlyPayment = { gstOwnedBy: string | null; reservation: { invoiceFlow: InvoiceFlow | null; sellerType: SellerType | null } | null };

/** The legacy monthly document a payment goes on; V2 GST-studio bookings are on the V2 commission invoice instead. */
export function legacyMonthlyDocumentFor(txn: LegacyMonthlyPayment): OwnerMonthlyInvoiceType | null {
    if (txn.reservation?.invoiceFlow === "V2" && txn.reservation.sellerType === "STUDIO") return null;
    return monthlyInvoiceTypeFor(txn.gstOwnedBy);
}

/** IGST s.12(3): renting a studio is supplied where the property is, so a bill of supply names each studio's state, falling back to the owner's location when none is recorded. */
export function billOfSupplyPlaceOfSupply(propertyStateCodes: Array<string | null | undefined>, fallback: string) {
    const codes = [...new Set(propertyStateCodes.filter((code): code is string => isValidGstStateCode(code)))].sort();
    return codes.length ? codes.map(gstStateLabel).join(", ") : fallback;
}

/** Customer documents that make a V2 GST-studio booking count on its owner's commission invoice for the month they are issued in (plan 8). */
const COMMISSION_EVENT_TYPES: InvoiceDocumentType[] = ["CUSTOMER_STUDIO_TAX_INVOICE", "SUPPLEMENTARY_INVOICE", "CREDIT_NOTE"];

export const v2CommissionBookingWhere = {
    invoiceFlow: "V2",
    sellerType: "STUDIO",
    markedForDeletion: false,
} satisfies Prisma.ReservationWhereInput;

/** Plan 8: a booking counts in the month its final, cancellation-fee or no-show invoice, supplementary invoice or credit note is issued, not when it starts. */
export const commissionEventWhere = (period: MonthlyPeriod) => ({
    documentType: { in: COMMISSION_EVENT_TYPES },
    recipientType: "CUSTOMER",
    issuedAt: { gte: period.periodStart, lte: period.periodEnd },
}) satisfies Prisma.InvoiceWhereInput;
