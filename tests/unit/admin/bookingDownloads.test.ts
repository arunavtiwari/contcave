import { describe, expect, it } from "vitest";

import { type BookingDocuments, bookingDownloads, monthlyDocumentDownloads } from "@/lib/admin/bookingDownloads";

const at = (day: number) => new Date(Date.UTC(2026, 9, day));

const booking = (overrides: Partial<BookingDocuments> = {}): BookingDocuments => ({
    vouchers: [],
    customerInvoices: [],
    ...overrides,
});

const labels = (documents: BookingDocuments) => bookingDownloads(documents).map((download) => download.label);

describe("bookingDownloads", () => {
    it("lists every payment's voucher and invoice, labelled by purpose, then refunds", () => {
        const downloads = bookingDownloads(booking({
            vouchers: [
                { id: "v-ext", voucherType: "RECEIPT_VOUCHER", purpose: "EXTENSION", createdAt: at(13) },
                { id: "v-refund", voucherType: "REFUND_VOUCHER", purpose: "BASE_BOOKING", createdAt: at(14) },
                { id: "v-base", voucherType: "RECEIPT_VOUCHER", purpose: "BASE_BOOKING", createdAt: at(10) },
                { id: "v-charge", voucherType: "RECEIPT_VOUCHER", purpose: "ADDITIONAL_CHARGE", createdAt: at(15) },
            ],
            customerInvoices: [
                { id: "i-charge", purpose: "ADDITIONAL_CHARGE", createdAt: at(15), documentType: "CUSTOMER_STUDIO_TAX_INVOICE" },
                { id: "i-base", purpose: "BASE_BOOKING", createdAt: at(10), documentType: "CUSTOMER_STUDIO_TAX_INVOICE" },
                { id: "i-ext", purpose: "EXTENSION", createdAt: at(13), documentType: "CUSTOMER_STUDIO_TAX_INVOICE" },
            ],
        }));

        expect(downloads).toEqual([
            { label: "Receipt voucher", href: "/api/documents/vouchers/v-base?download=1" },
            { label: "Receipt voucher – extension", href: "/api/documents/vouchers/v-ext?download=1" },
            { label: "Receipt voucher – additional charge", href: "/api/documents/vouchers/v-charge?download=1" },
            { label: "Refund voucher", href: "/api/documents/vouchers/v-refund?download=1" },
            { label: "Customer invoice", href: "/api/documents/invoices/i-base?download=1" },
            { label: "Customer invoice – extension", href: "/api/documents/invoices/i-ext?download=1" },
            { label: "Customer invoice – additional charge", href: "/api/documents/invoices/i-charge?download=1" },
        ]);
        expect(downloads.some((download) => /commission|bill of supply/i.test(download.label))).toBe(false);
    });

    it("numbers repeated payments of the same kind", () => {
        expect(labels(booking({
            customerInvoices: [
                { id: "a", purpose: "EXTENSION", createdAt: at(13), documentType: "CUSTOMER_STUDIO_TAX_INVOICE" },
                { id: "b", purpose: "EXTENSION", createdAt: at(14), documentType: "CUSTOMER_STUDIO_TAX_INVOICE" },
            ],
        }))).toEqual(["Customer invoice – extension", "Customer invoice – extension (2)"]);
    });

    it("shows a legacy invoice with no payment as the customer invoice", () => {
        expect(labels(booking({ customerInvoices: [{ id: "legacy", purpose: null, createdAt: at(3), documentType: "CUSTOMER_STUDIO_TAX_INVOICE" }] }))).toEqual(["Customer invoice"]);
    });

    it("lists damage receipts after refunds and before invoices, without a payment suffix", () => {
        expect(labels(booking({
            vouchers: [
                { id: "d", purpose: "ADDITIONAL_CHARGE", createdAt: at(12), voucherType: "DAMAGE_RECEIPT" },
                { id: "r", purpose: "BASE_BOOKING", createdAt: at(1), voucherType: "RECEIPT_VOUCHER" },
            ],
            customerInvoices: [{ id: "i", purpose: "BASE_BOOKING", createdAt: at(13), documentType: "CUSTOMER_STUDIO_TAX_INVOICE" }],
        }))).toEqual(["Receipt voucher", "Damage receipt", "Customer invoice"]);
    });

    it("names supplementary invoices and credit notes by their type", () => {
        expect(labels(booking({
            customerInvoices: [
                { id: "final", purpose: "BASE_BOOKING", createdAt: at(10), documentType: "CUSTOMER_STUDIO_TAX_INVOICE" },
                { id: "si", purpose: "EXTENSION", createdAt: at(11), documentType: "SUPPLEMENTARY_INVOICE" },
                { id: "cn", purpose: "BASE_BOOKING", createdAt: at(12), documentType: "CREDIT_NOTE" },
            ],
        }))).toEqual(["Customer invoice", "Credit note", "Supplementary invoice – extension"]);
    });

    it("returns nothing when no document exists", () => {
        expect(labels(booking())).toEqual([]);
    });
});

describe("monthlyDocumentDownloads", () => {
    it("offers the owner's commission invoice, bill of supply and self-invoice, newest of each kind", () => {
        expect(monthlyDocumentDownloads([
            { id: "bill-1", documentType: "OWNER_MONTHLY_BILL_OF_SUPPLY" },
            { id: "commission-new", documentType: "OWNER_MONTHLY_COMMISSION_INVOICE" },
            { id: "commission-old", documentType: "OWNER_MONTHLY_COMMISSION_INVOICE" },
            { id: "self", documentType: "OWNER_MONTHLY_SELF_INVOICE" },
        ])).toEqual([
            { label: "Commission invoice", href: "/api/documents/invoices/commission-new?download=1" },
            { label: "Bill of supply", href: "/api/documents/invoices/bill-1?download=1" },
            { label: "Self-invoice", href: "/api/documents/invoices/self?download=1" },
        ]);
    });

    it("returns nothing when the month has no document yet", () => {
        expect(monthlyDocumentDownloads([])).toEqual([]);
    });
});
