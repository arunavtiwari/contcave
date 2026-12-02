import "server-only";

import type { InvoiceDocumentType, PaymentVoucherType, Prisma } from "@prisma/client";

import { CUSTOMER_DOCUMENT_KINDS, type FinanceFilters } from "@/lib/admin/financeFilters";
import { monthPeriod } from "@/lib/admin/financeMonth";
import { pageSkip } from "@/lib/admin/pagination";
import { containsText } from "@/lib/db/textSearch";
import { recipientReversalPending } from "@/lib/invoice/creditNote";
import { CUSTOMER_DOCUMENT_TYPES } from "@/lib/invoice/documentTypes";
import { OWNER_MONTHLY_INVOICE_TYPES } from "@/lib/invoice/monthlyOwnerScope";
import prisma from "@/lib/prismadb";

export type FinanceDocumentRow = {
    id: string;
    kind: "invoice" | "voucher";
    number: string;
    documentType: InvoiceDocumentType | PaymentVoucherType;
    issuedAt: string | null;
    bookingId: string | null;
    partyName: string;
    studioName: string | null;
    ownerName: string | null;
    sellerGstin: string | null;
    sellerName: string | null;
    total: number;
    status: string;
    emailSentAt: string | null;
    url: string;
    /** A business customer's credit note whose input-credit reversal is not recorded yet. */
    reversalPending: boolean;
};

/** A row with its private storage reference, for server-side use (ZIP downloads); never sent to the browser. */
type StoredFinanceDocument =FinanceDocumentRow & { storageRef: string };

const publicRow = ({ storageRef: _storageRef, ...row }: StoredFinanceDocument): FinanceDocumentRow => row;

const nameOf = (user: { name: string | null; email: string | null } | null | undefined, fallback: string) => user?.name || user?.email || fallback;

const VOUCHER_TYPES: PaymentVoucherType[] = ["RECEIPT_VOUCHER", "REFUND_VOUCHER", "DAMAGE_RECEIPT"];

function selectedTypes(filters: Pick<FinanceFilters, "type">) {
    if (!filters.type) return { invoiceTypes: CUSTOMER_DOCUMENT_TYPES, voucherTypes: VOUCHER_TYPES };
    const kind = CUSTOMER_DOCUMENT_KINDS[filters.type];
    return { invoiceTypes: [...kind.invoiceTypes] as InvoiceDocumentType[], voucherTypes: [...kind.voucherTypes] as PaymentVoucherType[] };
}

function reservationFilter(filters: Pick<FinanceFilters, "owner" | "studio">): Prisma.ReservationWhereInput | null {
    if (!filters.owner && !filters.studio) return null;
    return {
        ...(filters.studio ? { listingId: filters.studio } : {}),
        ...(filters.owner ? { listing: { is: { userId: filters.owner } } } : {}),
    };
}

const issuedIn = (month: string) => {
    const period = monthPeriod(month);
    return { issuedAt: { gte: period.start, lte: period.end } };
};

type CustomerFilters = Pick<FinanceFilters, "month" | "type" | "seller" | "owner" | "studio" | "q">;

function customerInvoiceWhere(filters: CustomerFilters, types: InvoiceDocumentType[]): Prisma.InvoiceWhereInput {
    const reservation = reservationFilter(filters);
    return {
        documentType: { in: types },
        ...issuedIn(filters.month),
        ...(filters.seller ? { sellerGstin: filters.seller } : {}),
        ...(reservation ? { reservation: { is: reservation } } : {}),
        ...(filters.q
            ? {
                  OR: [
                      { invoiceNumber: containsText(filters.q) },
                      { reservation: { is: { bookingId: containsText(filters.q) } } },
                      { user: { is: { name: containsText(filters.q) } } },
                      { user: { is: { email: containsText(filters.q) } } },
                  ],
              }
            : {}),
    };
}

function customerVoucherWhere(filters: CustomerFilters, types: PaymentVoucherType[]): Prisma.PaymentVoucherWhereInput {
    const reservation = reservationFilter(filters);
    return {
        voucherType: { in: types },
        ...issuedIn(filters.month),
        ...(filters.seller ? { sellerGstin: filters.seller } : {}),
        ...(reservation ? { reservation: { is: reservation } } : {}),
        ...(filters.q
            ? {
                  OR: [
                      { voucherNumber: containsText(filters.q) },
                      { reservation: { is: { bookingId: containsText(filters.q) } } },
                      { user: { is: { name: containsText(filters.q) } } },
                      { user: { is: { email: containsText(filters.q) } } },
                  ],
              }
            : {}),
    };
}

const bookingSelect = {
    select: { bookingId: true, listing: { select: { title: true, user: { select: { name: true, email: true } } } } },
} as const;

const invoiceRowSelect = {
    id: true,
    invoiceNumber: true,
    documentType: true,
    issuedAt: true,
    totalAmount: true,
    status: true,
    emailSentAt: true,
    invoiceUrl: true,
    sellerGstin: true,
    sellerLegalName: true,
    pendingRecipientReversal: true,
    reversalRecordedAt: true,
    user: { select: { name: true, email: true } },
    reservation: bookingSelect,
} satisfies Prisma.InvoiceSelect;

const voucherRowSelect = {
    id: true,
    voucherNumber: true,
    voucherType: true,
    issuedAt: true,
    amount: true,
    status: true,
    emailSentAt: true,
    voucherUrl: true,
    sellerGstin: true,
    sellerLegalName: true,
    user: { select: { name: true, email: true } },
    reservation: bookingSelect,
} satisfies Prisma.PaymentVoucherSelect;

type InvoiceRowSource = Prisma.InvoiceGetPayload<{ select: typeof invoiceRowSelect }>;
type VoucherRowSource = Prisma.PaymentVoucherGetPayload<{ select: typeof voucherRowSelect }>;

function invoiceRow(invoice: InvoiceRowSource): StoredFinanceDocument {
    return {
        id: invoice.id,
        kind: "invoice",
        number: invoice.invoiceNumber,
        documentType: invoice.documentType,
        issuedAt: invoice.issuedAt?.toISOString() ?? null,
        bookingId: invoice.reservation?.bookingId ?? null,
        partyName: nameOf(invoice.user, "Recipient"),
        studioName: invoice.reservation?.listing.title ?? null,
        ownerName: invoice.reservation ? nameOf(invoice.reservation.listing.user, "Owner") : null,
        sellerGstin: invoice.sellerGstin,
        sellerName: invoice.sellerLegalName,
        total: invoice.totalAmount,
        status: invoice.status,
        emailSentAt: invoice.emailSentAt?.toISOString() ?? null,
        url: invoice.invoiceUrl ? `/api/documents/invoices/${invoice.id}` : "",
        reversalPending: invoice.documentType === "CREDIT_NOTE" && recipientReversalPending(invoice),
        storageRef: invoice.invoiceUrl,
    };
}

function voucherRow(voucher: VoucherRowSource): StoredFinanceDocument {
    return {
        id: voucher.id,
        kind: "voucher",
        number: voucher.voucherNumber,
        documentType: voucher.voucherType,
        issuedAt: voucher.issuedAt?.toISOString() ?? null,
        bookingId: voucher.reservation?.bookingId ?? null,
        partyName: nameOf(voucher.user, "Recipient"),
        studioName: voucher.reservation?.listing.title ?? null,
        ownerName: voucher.reservation ? nameOf(voucher.reservation.listing.user, "Owner") : null,
        sellerGstin: voucher.sellerGstin,
        sellerName: voucher.sellerLegalName,
        total: voucher.amount,
        status: voucher.status,
        emailSentAt: voucher.emailSentAt?.toISOString() ?? null,
        url: voucher.voucherUrl ? `/api/documents/vouchers/${voucher.id}` : "",
        reversalPending: false,
        storageRef: voucher.voucherUrl,
    };
}

const newestFirst = (a: FinanceDocumentRow, b: FinanceDocumentRow) =>
    (b.issuedAt ?? "").localeCompare(a.issuedAt ?? "") || b.number.localeCompare(a.number);

const issuedOrder = [{ issuedAt: "desc" }, { id: "desc" }] as const;

/** One page of customer documents (invoice-type and vouchers merged, newest first) and the filtered total. */
export async function findCustomerDocuments(filters: CustomerFilters & { page: number; pageSize: number }) {
    const { rows, total } = await customerDocuments(filters);
    return { rows: rows.map(publicRow), total };
}

async function customerDocuments(filters: CustomerFilters & { page: number; pageSize: number }) {
    const { invoiceTypes, voucherTypes } = selectedTypes(filters);
    const invoiceWhere = customerInvoiceWhere(filters, invoiceTypes);
    const voucherWhere = customerVoucherWhere(filters, voucherTypes);
    const window = pageSkip(filters) + filters.pageSize;
    const [invoices, vouchers, invoiceTotal, voucherTotal] = await Promise.all([
        invoiceTypes.length ? prisma.invoice.findMany({ where: invoiceWhere, select: invoiceRowSelect, orderBy: [...issuedOrder], take: window }) : [],
        voucherTypes.length ? prisma.paymentVoucher.findMany({ where: voucherWhere, select: voucherRowSelect, orderBy: [...issuedOrder], take: window }) : [],
        invoiceTypes.length ? prisma.invoice.count({ where: invoiceWhere }) : 0,
        voucherTypes.length ? prisma.paymentVoucher.count({ where: voucherWhere }) : 0,
    ]);
    const rows = [...invoices.map(invoiceRow), ...vouchers.map(voucherRow)].sort(newestFirst).slice(pageSkip(filters), window);
    return { rows, total: invoiceTotal + voucherTotal };
}

/** Every customer document matching the filters (CSV, ZIP), newest first, at most `limit`. */
export async function allCustomerDocuments(filters: CustomerFilters, limit: number) {
    return (await customerDocuments({ ...filters, page: 1, pageSize: limit })).rows;
}

export async function countCustomerDocuments(filters: CustomerFilters) {
    const { invoiceTypes, voucherTypes } = selectedTypes(filters);
    const [invoices, vouchers] = await Promise.all([
        invoiceTypes.length ? prisma.invoice.count({ where: customerInvoiceWhere(filters, invoiceTypes) }) : 0,
        voucherTypes.length ? prisma.paymentVoucher.count({ where: customerVoucherWhere(filters, voucherTypes) }) : 0,
    ]);
    return invoices + vouchers;
}

type OwnerFilters = Pick<FinanceFilters, "month" | "owner" | "gst" | "q">;

const REGISTERED_OWNER_TYPES: InvoiceDocumentType[] = ["OWNER_MONTHLY_COMMISSION_INVOICE"];

function ownerDocumentTypes(gst: OwnerFilters["gst"]): InvoiceDocumentType[] {
    if (gst === "registered") return REGISTERED_OWNER_TYPES;
    const all: InvoiceDocumentType[] = [...OWNER_MONTHLY_INVOICE_TYPES];
    return gst === "unregistered" ? all.filter((type) => !REGISTERED_OWNER_TYPES.includes(type)) : all;
}

function ownerDocumentWhere(filters: OwnerFilters): Prisma.InvoiceWhereInput {
    return {
        documentType: { in: ownerDocumentTypes(filters.gst) },
        ...issuedIn(filters.month),
        ...(filters.owner ? { userId: filters.owner } : {}),
        ...(filters.q
            ? { OR: [{ invoiceNumber: containsText(filters.q) }, { user: { is: { name: containsText(filters.q) } } }, { user: { is: { email: containsText(filters.q) } } }] }
            : {}),
    };
}

/** Owner monthly documents (commission invoices, bills of supply) for one month. */
export async function findOwnerDocuments(filters: OwnerFilters & { page: number; pageSize: number }) {
    const { rows, total } = await ownerDocuments(filters);
    return { rows: rows.map(publicRow), total };
}

async function ownerDocuments(filters: OwnerFilters & { page: number; pageSize: number }) {
    const where = ownerDocumentWhere(filters);
    const [invoices, total] = await Promise.all([
        prisma.invoice.findMany({ where, select: invoiceRowSelect, orderBy: [...issuedOrder], skip: pageSkip(filters), take: filters.pageSize }),
        prisma.invoice.count({ where }),
    ]);
    return { rows: invoices.map(invoiceRow), total };
}

export async function allOwnerDocuments(filters: OwnerFilters, limit: number) {
    return (await ownerDocuments({ ...filters, page: 1, pageSize: limit })).rows;
}

export const countOwnerDocuments = (filters: OwnerFilters) => prisma.invoice.count({ where: ownerDocumentWhere(filters) });

/** Filter choices: owners with studios, their studios, and the seller GSTINs used on documents that month. */
export async function financeFilterOptions(filters: Pick<FinanceFilters, "month" | "owner">) {
    const [owners, studios, invoiceSellers, voucherSellers] = await Promise.all([
        prisma.user.findMany({
            where: { role: "OWNER", listings: { some: {} } },
            select: { id: true, name: true, email: true },
            orderBy: { name: "asc" },
        }),
        prisma.listing.findMany({
            where: filters.owner ? { userId: filters.owner } : {},
            select: { id: true, title: true },
            orderBy: { title: "asc" },
        }),
        prisma.invoice.findMany({
            where: { ...issuedIn(filters.month), sellerGstin: { not: null } },
            distinct: ["sellerGstin"],
            select: { sellerGstin: true, sellerLegalName: true },
        }),
        prisma.paymentVoucher.findMany({
            where: { ...issuedIn(filters.month), sellerGstin: { not: null } },
            distinct: ["sellerGstin"],
            select: { sellerGstin: true, sellerLegalName: true },
        }),
    ]);
    const sellers = new Map<string, string>();
    for (const seller of [...invoiceSellers, ...voucherSellers]) {
        if (seller.sellerGstin) sellers.set(seller.sellerGstin, `${seller.sellerLegalName ?? "Seller"} (${seller.sellerGstin})`);
    }
    return {
        owners: owners.map((owner) => ({ value: owner.id, label: nameOf(owner, "Owner") })),
        studios: studios.map((studio) => ({ value: studio.id, label: studio.title })),
        sellers: [...sellers].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label)),
    };
}
