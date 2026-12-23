import "server-only";

import type { Prisma } from "@prisma/client";

import type { FinanceFilters } from "@/lib/admin/financeFilters";
import { monthLabel, monthPeriod } from "@/lib/admin/financeMonth";
import { pageSkip } from "@/lib/admin/pagination";
import { type CommissionInvoiceRef, type MonthlyStatement, monthlyStatement, type PayoutSource, type PayoutStatement, payoutStatement, SETTLED_OUTSIDE_LABEL } from "@/lib/admin/settlements";
import { getArkanetParty } from "@/lib/invoice/gstDocument";
import { type InvoicePDFData, pdfMoney } from "@/lib/invoice/pdfBlob";
import { roundMoney } from "@/lib/money";
import prisma from "@/lib/prismadb";
import { formatShortDate } from "@/lib/utils";

const payoutSelect = {
    id: true,
    amount: true,
    baseAmountBeforeGst: true,
    payoutAmountToOwner: true,
    payoutPercentToOwner: true,
    payoutDoneAt: true,
    payoutDueAt: true,
    cfOrderId: true,
    metadata: true,
    bookingId: true,
    reservation: {
        select: {
            bookingId: true,
            startDate: true,
            listing: { select: { title: true, user: { select: { id: true, name: true, email: true } } } },
        },
    },
} satisfies Prisma.TransactionSelect;

type PayoutRow = Prisma.TransactionGetPayload<{ select: typeof payoutSelect }>;

function toSource(row: PayoutRow): PayoutSource | null {
    const listing = row.reservation?.listing;
    if (!listing) return null;
    return {
        ...row,
        bookingId: row.reservation?.bookingId ?? row.bookingId ?? "",
        bookingDate: row.reservation?.startDate ?? null,
        studioName: listing.title,
        ownerId: listing.user.id,
        ownerName: listing.user.name || listing.user.email || "Owner",
    };
}

const toStatements = (rows: PayoutRow[]) => rows.flatMap((row) => {
    const source = toSource(row);
    return source ? [payoutStatement(source)] : [];
});

type SettlementFilters = Pick<FinanceFilters, "month" | "owner" | "studio" | "status">;

function payoutWhere(filters: SettlementFilters): Prisma.TransactionWhereInput {
    const period = monthPeriod(filters.month);
    const inMonth = { gte: period.start, lte: period.end };
    const paid: Prisma.TransactionWhereInput = { payoutDoneAt: inMonth };
    const due: Prisma.TransactionWhereInput = {
        status: "SUCCESS",
        payoutDueAt: inMonth,
        OR: [{ payoutDoneAt: null }, { payoutDoneAt: { isSet: false } }],
    };
    const status = filters.status === "paid" ? paid : filters.status === "due" ? due : { OR: [paid, due] };
    return {
        AND: [status],
        ...(filters.owner || filters.studio
            ? {
                  reservation: {
                      is: {
                          ...(filters.studio ? { listingId: filters.studio } : {}),
                          ...(filters.owner ? { listing: { is: { userId: filters.owner } } } : {}),
                      },
                  },
              }
            : {}),
    };
}

const payoutOrder = [{ payoutDoneAt: "desc" }, { payoutDueAt: "desc" }, { id: "desc" }] as const;

/** One page of payouts for the month (paid in it, or due in it and not yet paid), each as its settlement statement. */
export async function findSettlements(filters: SettlementFilters & { page: number; pageSize: number }) {
    const where = payoutWhere(filters);
    const [rows, total] = await Promise.all([
        prisma.transaction.findMany({ where, select: payoutSelect, orderBy: [...payoutOrder], skip: pageSkip(filters), take: filters.pageSize }),
        prisma.transaction.count({ where }),
    ]);
    return { rows: toStatements(rows), total };
}

export async function allSettlements(filters: SettlementFilters, limit: number) {
    const rows = await prisma.transaction.findMany({ where: payoutWhere(filters), select: payoutSelect, orderBy: [...payoutOrder], take: limit });
    return toStatements(rows);
}

export async function getPayoutStatement(transactionId: string): Promise<PayoutStatement | null> {
    const row = await prisma.transaction.findUnique({ where: { id: transactionId }, select: payoutSelect });
    const source = row ? toSource(row) : null;
    return source ? payoutStatement(source) : null;
}

/** Every commission invoice issued to these owners in the month (legacy and V2, one per owner GSTIN), less commission credit notes. */
async function commissionInvoices(ownerIds: string[], month: string) {
    const period = monthPeriod(month);
    const invoices = ownerIds.length
        ? await prisma.invoice.findMany({
              where: {
                  userId: { in: ownerIds },
                  issuedAt: { gte: period.start, lte: period.end },
                  OR: [{ documentType: "OWNER_MONTHLY_COMMISSION_INVOICE" }, { documentType: "CREDIT_NOTE", recipientType: "OWNER", reverseCharge: false }],
              },
              orderBy: [{ issuedAt: "asc" }, { invoiceNumber: "asc" }],
              select: { id: true, userId: true, documentType: true, invoiceNumber: true, taxableValue: true, amount: true, gstAmount: true, totalAmount: true },
          })
        : [];
    const byOwner = new Map<string, CommissionInvoiceRef[]>();
    for (const invoice of invoices) {
        const sign = invoice.documentType === "CREDIT_NOTE" ? -1 : 1;
        byOwner.set(invoice.userId, [...(byOwner.get(invoice.userId) ?? []), {
            id: invoice.id,
            number: invoice.invoiceNumber,
            taxableValue: sign * (invoice.taxableValue ?? invoice.amount),
            gstAmount: sign * (invoice.gstAmount ?? 0),
            total: sign * invoice.totalAmount,
        }]);
    }
    return byOwner;
}

/** Every owner ContCave paid in the month, each with their payouts added up and tied to the month's commission invoices. */
export async function monthlyStatements(filters: Pick<FinanceFilters, "month" | "owner">): Promise<MonthlyStatement[]> {
    const payouts = (await allSettlements({ month: filters.month, owner: filters.owner, status: "paid" }, 5_000)).filter((payout) => !payout.settledOutside);
    const byOwner = new Map<string, PayoutStatement[]>();
    for (const payout of payouts) byOwner.set(payout.ownerId, [...(byOwner.get(payout.ownerId) ?? []), payout]);
    const invoices = await commissionInvoices([...byOwner.keys()], filters.month);
    return [...byOwner.values()]
        .map((ownerPayouts) => monthlyStatement(ownerPayouts[0], ownerPayouts, invoices.get(ownerPayouts[0].ownerId) ?? []))
        .sort((a, b) => a.ownerName.localeCompare(b.ownerName));
}

export async function getMonthlyStatement(ownerId: string, month: string) {
    return (await monthlyStatements({ month, owner: ownerId }))[0] ?? null;
}

const istDate = (value: string | null) => (value ? formatShortDate(value) : "Not paid yet");

const ownerParty = (ownerName: string) => ({ name: ownerName });

/** A payout's settlement statement in the shared document layout. */
export function payoutStatementPdf(statement: PayoutStatement): InvoicePDFData & { documentType: "SETTLEMENT_STATEMENT" } {
    return {
        documentType: "SETTLEMENT_STATEMENT",
        invoiceNumber: `Payout ${statement.bookingId}`,
        invoiceDate: new Date(statement.paidAt ?? statement.dueAt ?? Date.now()),
        metaCells: [
            { label: "Payout date", value: statement.settledOutside ? SETTLED_OUTSIDE_LABEL : istDate(statement.paidAt) },
            { label: "Bank reference", value: statement.reference || "Not recorded" },
            { label: "Booking ID", value: statement.bookingId },
        ],
        studioName: statement.studioName,
        bookingDate: statement.bookingDate ? new Date(statement.bookingDate) : null,
        billedBy: getArkanetParty(),
        billedTo: ownerParty(statement.ownerName),
        lineItems: statement.lines.map((line) => ({ description: line.label, taxableValue: line.amount })),
        columns: ["Amount"],
        amount: statement.netPaid,
        totalAmount: statement.netPaid,
        totalLabel: statement.settledOutside ? "Owed to the studio" : "Net paid",
        notes: statement.settledOutside
            ? ["This offline booking was settled with the studio outside ContCave; the lines are the breakdown recorded with it."]
            : ["Deductions follow clause 12 of the host terms."],
    };
}

/** An owner's monthly settlement statement: one line per payout, the month's deductions and the tie to the commission invoice. */
export function monthlyStatementPdf(statement: MonthlyStatement, month: string): InvoicePDFData & { documentType: "SETTLEMENT_STATEMENT" } {
    const invoices = statement.commissionInvoices;
    const numbers = invoices.map((invoice) => invoice.number).join(", ");
    return {
        documentType: "SETTLEMENT_STATEMENT",
        invoiceNumber: `Statement ${month}`,
        invoiceDate: monthPeriod(month).end,
        metaCells: [
            { label: "Month", value: monthLabel(month) },
            { label: "Payouts", value: String(statement.payouts.length) },
            { label: invoices.length > 1 ? "Commission documents" : "Commission invoice", value: numbers || "None this month" },
        ],
        billedBy: getArkanetParty(),
        billedTo: ownerParty(statement.ownerName),
        lineItems: statement.payouts.map((payout) => ({
            description: `${payout.bookingId} · ${payout.studioName}`,
            subText: `Paid ${istDate(payout.paidAt)}${payout.reference ? ` · ${payout.reference}` : ""}`,
            taxableValue: payout.netPaid,
            amounts: [payout.bookingValue, payout.gst, roundMoney(payout.netPaid - payout.bookingValue - payout.gst), payout.netPaid],
        })),
        columns: ["Booking value", "GST", "Deductions", "Net paid"],
        amount: statement.netPaid,
        totalAmount: statement.netPaid,
        totalLabel: "Net paid",
        notes: [
            `Booking value ${pdfMoney(statement.bookingValue)}, GST ${pdfMoney(statement.gst)}.`,
            `Deductions: commission ${pdfMoney(statement.commission)}, GST on commission ${pdfMoney(statement.commissionGst)}, TCS ${pdfMoney(statement.tcs)}, TDS ${pdfMoney(statement.tds)}, recovery ${pdfMoney(statement.recovery)}.`,
            ...invoices.map((invoice) => `${invoice.number}: commission ${pdfMoney(invoice.taxableValue)} + GST ${pdfMoney(invoice.gstAmount)} = ${pdfMoney(invoice.total)}.`),
            invoices.length
                ? `Difference between the commission on these documents and this month's payouts: ${pdfMoney(statement.commissionDifference ?? 0)}.`
                : "No commission invoice was issued for this month.",
        ],
    };
}
