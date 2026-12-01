import type { InvoiceDocumentType, PaymentVoucherType, TransactionPurpose } from "@prisma/client";

import { OWNER_MONTHLY_INVOICE_TYPES, type OwnerMonthlyInvoiceType } from "@/lib/invoice/monthlyOwnerScope";

export type BookingDownload = { label: string; href: string };

type DocumentRef = { id: string; purpose: TransactionPurpose | null; createdAt: Date };

export type BookingDocuments = {
    vouchers: Array<DocumentRef & { voucherType: PaymentVoucherType }>;
    customerInvoices: Array<DocumentRef & { documentType: InvoiceDocumentType }>;
};

export type OwnerMonthlyInvoice = { id: string; documentType: OwnerMonthlyInvoiceType };

const DOCUMENT_NAMES = {
    RECEIPT_VOUCHER: "Payment voucher",
    REFUND_VOUCHER: "Refund voucher",
    DAMAGE_RECEIPT: "Damage receipt",
    CUSTOMER_INVOICE: "Customer invoice",
    SUPPLEMENTARY_INVOICE: "Supplementary invoice",
    CREDIT_NOTE: "Credit note",
    OWNER_MONTHLY_COMMISSION_INVOICE: "ContCave commission invoice",
    OWNER_MONTHLY_BILL_OF_SUPPLY: "Bill of supply",
} as const;

const PURPOSE_ORDER: Array<TransactionPurpose | null> = ["BASE_BOOKING", null, "EXTENSION", "ADDITIONAL_CHARGE"];

export const PAYMENT_PURPOSE_LABELS: Record<TransactionPurpose, string> = {
    BASE_BOOKING: "Booking",
    EXTENSION: "Extension",
    ADDITIONAL_CHARGE: "Additional charge",
};

export const documentLabel = (kind: keyof typeof DOCUMENT_NAMES, purpose: TransactionPurpose | null = null) =>
    purpose && purpose !== "BASE_BOOKING"
        ? `${DOCUMENT_NAMES[kind]} – ${PAYMENT_PURPOSE_LABELS[purpose].toLowerCase()}`
        : DOCUMENT_NAMES[kind];

/** The download name for a customer invoice-type document. */
export const customerDocumentKind = (documentType: InvoiceDocumentType) =>
    documentType === "SUPPLEMENTARY_INVOICE" || documentType === "CREDIT_NOTE" ? documentType : "CUSTOMER_INVOICE";

const downloadHref = (kind: "invoices" | "vouchers", id: string) => `/api/documents/${kind}/${id}?download=1`;

export const byPurpose = <T extends DocumentRef>(documents: T[]) =>
    [...documents].sort((a, b) =>
        PURPOSE_ORDER.indexOf(a.purpose) - PURPOSE_ORDER.indexOf(b.purpose) || a.createdAt.getTime() - b.createdAt.getTime()
    );

function numberRepeats(downloads: BookingDownload[]): BookingDownload[] {
    const seen = new Map<string, number>();
    return downloads.map((download) => {
        const count = (seen.get(download.label) ?? 0) + 1;
        seen.set(download.label, count);
        return count > 1 ? { ...download, label: `${download.label} (${count})` } : download;
    });
}

export function bookingDownloads(booking: BookingDocuments): BookingDownload[] {
    const vouchers = (voucherType: PaymentVoucherType) =>
        byPurpose(booking.vouchers.filter((voucher) => voucher.voucherType === voucherType)).map((voucher) => ({
            label: documentLabel(voucherType, voucherType === "DAMAGE_RECEIPT" ? null : voucher.purpose),
            href: downloadHref("vouchers", voucher.id),
        }));

    const customerInvoices = byPurpose(booking.customerInvoices).map((invoice) => ({
        label: documentLabel(customerDocumentKind(invoice.documentType), invoice.purpose),
        href: downloadHref("invoices", invoice.id),
    }));

    return numberRepeats([...vouchers("RECEIPT_VOUCHER"), ...vouchers("REFUND_VOUCHER"), ...vouchers("DAMAGE_RECEIPT"), ...customerInvoices]);
}

export const monthlyDocumentDownloads = (invoices: OwnerMonthlyInvoice[]): BookingDownload[] =>
    OWNER_MONTHLY_INVOICE_TYPES.flatMap((documentType) => {
        const invoice = invoices.find((candidate) => candidate.documentType === documentType);
        return invoice ? [{ label: documentLabel(documentType), href: downloadHref("invoices", invoice.id) }] : [];
    });
