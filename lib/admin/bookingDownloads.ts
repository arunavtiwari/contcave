import type { PaymentVoucherType, TransactionPurpose } from "@prisma/client";

import { OWNER_MONTHLY_INVOICE_TYPES, type OwnerMonthlyInvoiceType } from "@/lib/invoice/monthlyOwnerScope";

export type BookingDownload = { label: string; href: string };

type DocumentRef = { id: string; purpose: TransactionPurpose | null; createdAt: Date };

export type BookingDocuments = {
    bookingId: string;
    ownerId: string;
    vouchers: Array<DocumentRef & { voucherType: PaymentVoucherType }>;
    customerInvoices: DocumentRef[];
};

export type OwnerMonthlyInvoice = {
    id: string;
    documentType: OwnerMonthlyInvoiceType;
    userId: string;
    bookingRefs: string[];
};

const DOCUMENT_NAMES = {
    RECEIPT_VOUCHER: "Payment voucher",
    REFUND_VOUCHER: "Refund voucher",
    CUSTOMER_INVOICE: "Customer invoice",
    OWNER_MONTHLY_COMMISSION_INVOICE: "ContCave commission invoice",
    OWNER_MONTHLY_BILL_OF_SUPPLY: "Bill of supply",
} as const;

const PURPOSE_ORDER: Array<TransactionPurpose | null> = ["BASE_BOOKING", null, "EXTENSION", "ADDITIONAL_CHARGE"];

const PURPOSE_SUFFIX: Record<TransactionPurpose, string> = {
    BASE_BOOKING: "",
    EXTENSION: " – extension",
    ADDITIONAL_CHARGE: " – additional charge",
};

export const documentLabel = (kind: keyof typeof DOCUMENT_NAMES, purpose: TransactionPurpose | null = null) =>
    `${DOCUMENT_NAMES[kind]}${purpose ? PURPOSE_SUFFIX[purpose] : ""}`;

const downloadHref = (kind: "invoices" | "vouchers", id: string) => `/api/documents/${kind}/${id}?download=1`;

const byPurpose = <T extends DocumentRef>(documents: T[]) =>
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

export function lineItemBookingRefs(lineItems: unknown): string[] {
    if (!Array.isArray(lineItems)) return [];
    return lineItems.flatMap((item: unknown) =>
        item && typeof item === "object" && "description" in item && typeof item.description === "string" ? [item.description] : []
    );
}

const coveringMonthlyInvoice = (booking: BookingDocuments, invoices: OwnerMonthlyInvoice[], documentType: OwnerMonthlyInvoiceType) =>
    invoices.find((invoice) =>
        invoice.documentType === documentType
        && invoice.userId === booking.ownerId
        && invoice.bookingRefs.includes(booking.bookingId)
    );

export function bookingDownloads(booking: BookingDocuments, monthlyInvoices: OwnerMonthlyInvoice[]): BookingDownload[] {
    const vouchers = (voucherType: PaymentVoucherType) =>
        byPurpose(booking.vouchers.filter((voucher) => voucher.voucherType === voucherType)).map((voucher) => ({
            label: documentLabel(voucherType, voucher.purpose),
            href: downloadHref("vouchers", voucher.id),
        }));

    const customerInvoices = byPurpose(booking.customerInvoices).map((invoice) => ({
        label: documentLabel("CUSTOMER_INVOICE", invoice.purpose),
        href: downloadHref("invoices", invoice.id),
    }));

    const monthly = OWNER_MONTHLY_INVOICE_TYPES.flatMap((documentType) => {
        const invoice = coveringMonthlyInvoice(booking, monthlyInvoices, documentType);
        return invoice ? [{ label: documentLabel(documentType), href: downloadHref("invoices", invoice.id) }] : [];
    });

    return numberRepeats([...vouchers("RECEIPT_VOUCHER"), ...vouchers("REFUND_VOUCHER"), ...customerInvoices, ...monthly]);
}
