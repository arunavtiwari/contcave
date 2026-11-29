import type { Prisma } from "@prisma/client";

import { PAYOUT_ELIGIBLE_RESERVATION_STATUSES } from "@/lib/reservation/status";

export const OWNER_MONTHLY_INVOICE_TYPES = ["OWNER_MONTHLY_COMMISSION_INVOICE", "OWNER_MONTHLY_BILL_OF_SUPPLY"] as const;
export type OwnerMonthlyInvoiceType = (typeof OWNER_MONTHLY_INVOICE_TYPES)[number];

export type MonthlyPeriod = { periodStart: Date; periodEnd: Date };

export const monthlyBillableReservationWhere = (period: MonthlyPeriod) => ({
    markedForDeletion: false,
    status: { in: PAYOUT_ELIGIBLE_RESERVATION_STATUSES },
    startDate: { gte: period.periodStart, lte: period.periodEnd },
}) satisfies Prisma.ReservationWhereInput;

export const monthlyInvoiceTypeFor = (gstOwnedBy: string | null): OwnerMonthlyInvoiceType =>
    gstOwnedBy === "STUDIO" ? "OWNER_MONTHLY_COMMISSION_INVOICE" : "OWNER_MONTHLY_BILL_OF_SUPPLY";
