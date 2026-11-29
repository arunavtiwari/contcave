import type { Prisma, ReservationStatus, TransactionStatus } from "@prisma/client";

export const OWNER_MONTHLY_INVOICE_TYPES = ["OWNER_MONTHLY_COMMISSION_INVOICE", "OWNER_MONTHLY_BILL_OF_SUPPLY"] as const;
export type OwnerMonthlyInvoiceType = (typeof OWNER_MONTHLY_INVOICE_TYPES)[number];

export type MonthlyPeriod = { periodStart: Date; periodEnd: Date };

const BILLABLE_RESERVATION_STATUS: ReservationStatus = "COMPLETED";
const BILLABLE_TRANSACTION_STATUS: TransactionStatus = "SUCCESS";

export const monthlyBillableReservationWhere = (period: MonthlyPeriod) => ({
    markedForDeletion: false,
    status: BILLABLE_RESERVATION_STATUS,
    checkedInAt: { not: null },
    startDate: { gte: period.periodStart, lte: period.periodEnd },
}) satisfies Prisma.ReservationWhereInput;

export const monthlyBillableTransactionWhere = { status: BILLABLE_TRANSACTION_STATUS } satisfies Prisma.TransactionWhereInput;

export const monthlyInvoiceTypeFor = (gstOwnedBy: string | null): OwnerMonthlyInvoiceType =>
    gstOwnedBy === "STUDIO" ? "OWNER_MONTHLY_COMMISSION_INVOICE" : "OWNER_MONTHLY_BILL_OF_SUPPLY";
