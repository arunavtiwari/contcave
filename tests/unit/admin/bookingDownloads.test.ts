import { describe, expect, it } from "vitest";

import { type BookingDocuments, bookingDownloads, lineItemBookingRefs, type OwnerMonthlyInvoice } from "@/lib/admin/bookingDownloads";

const at = (day: number) => new Date(Date.UTC(2026, 9, day));

const booking = (overrides: Partial<BookingDocuments> = {}): BookingDocuments => ({
    bookingId: "CC-1001",
    ownerId: "owner-1",
    vouchers: [],
    customerInvoices: [],
    ...overrides,
});

const monthly = (overrides: Partial<OwnerMonthlyInvoice> = {}): OwnerMonthlyInvoice => ({
    id: "monthly-1",
    documentType: "OWNER_MONTHLY_COMMISSION_INVOICE",
    userId: "owner-1",
    bookingRefs: ["CC-0999", "CC-1001"],
    ...overrides,
});

const labels = (documents: BookingDocuments, invoices: OwnerMonthlyInvoice[] = []) =>
    bookingDownloads(documents, invoices).map((download) => download.label);

describe("bookingDownloads", () => {
    it("lists every payment's voucher and invoice, labelled by purpose, then refunds and the monthly document", () => {
        const downloads = bookingDownloads(booking({
            vouchers: [
                { id: "v-ext", voucherType: "RECEIPT_VOUCHER", purpose: "EXTENSION", createdAt: at(13) },
                { id: "v-refund", voucherType: "REFUND_VOUCHER", purpose: "BASE_BOOKING", createdAt: at(14) },
                { id: "v-base", voucherType: "RECEIPT_VOUCHER", purpose: "BASE_BOOKING", createdAt: at(10) },
                { id: "v-charge", voucherType: "RECEIPT_VOUCHER", purpose: "ADDITIONAL_CHARGE", createdAt: at(15) },
            ],
            customerInvoices: [
                { id: "i-charge", purpose: "ADDITIONAL_CHARGE", createdAt: at(15) },
                { id: "i-base", purpose: "BASE_BOOKING", createdAt: at(10) },
                { id: "i-ext", purpose: "EXTENSION", createdAt: at(13) },
            ],
        }), [monthly({ id: "commission-1" })]);

        expect(downloads).toEqual([
            { label: "Payment voucher", href: "/api/documents/vouchers/v-base?download=1" },
            { label: "Payment voucher – extension", href: "/api/documents/vouchers/v-ext?download=1" },
            { label: "Payment voucher – additional charge", href: "/api/documents/vouchers/v-charge?download=1" },
            { label: "Refund voucher", href: "/api/documents/vouchers/v-refund?download=1" },
            { label: "Customer invoice", href: "/api/documents/invoices/i-base?download=1" },
            { label: "Customer invoice – extension", href: "/api/documents/invoices/i-ext?download=1" },
            { label: "Customer invoice – additional charge", href: "/api/documents/invoices/i-charge?download=1" },
            { label: "ContCave commission invoice", href: "/api/documents/invoices/commission-1?download=1" },
        ]);
    });

    it("numbers repeated payments of the same kind", () => {
        expect(labels(booking({
            customerInvoices: [
                { id: "a", purpose: "EXTENSION", createdAt: at(13) },
                { id: "b", purpose: "EXTENSION", createdAt: at(14) },
            ],
        }))).toEqual(["Customer invoice – extension", "Customer invoice – extension (2)"]);
    });

    it("shows a legacy invoice with no payment as the customer invoice", () => {
        expect(labels(booking({ customerInvoices: [{ id: "legacy", purpose: null, createdAt: at(3) }] }))).toEqual(["Customer invoice"]);
    });

    it("returns nothing when no document exists", () => {
        expect(labels(booking())).toEqual([]);
    });

    it("shows each monthly document that actually lists the booking, under its own label", () => {
        expect(labels(booking(), [
            monthly({ id: "bill-1", documentType: "OWNER_MONTHLY_BILL_OF_SUPPLY" }),
            monthly({ id: "commission-1" }),
        ])).toEqual(["ContCave commission invoice", "Bill of supply"]);
        expect(labels(booking(), [monthly({ documentType: "OWNER_MONTHLY_BILL_OF_SUPPLY" })])).toEqual(["Bill of supply"]);
    });

    it("hides a monthly document that doesn't contain the booking or belongs to another owner", () => {
        expect(labels(booking(), [monthly({ bookingRefs: ["CC-0999"] })])).toEqual([]);
        expect(labels(booking(), [monthly({ userId: "owner-2" })])).toEqual([]);
    });

    it("uses the first covering invoice of each kind", () => {
        const downloads = bookingDownloads(booking(), [monthly({ id: "newest" }), monthly({ id: "older" })]);
        expect(downloads.map((download) => download.href)).toEqual(["/api/documents/invoices/newest?download=1"]);
    });
});

describe("lineItemBookingRefs", () => {
    it("reads the booking ref from each stored line item and ignores anything malformed", () => {
        expect(lineItemBookingRefs([{ description: "CC-1", rate: 10 }, { rate: 5 }, null, { description: 7 }, { description: "CC-2" }])).toEqual(["CC-1", "CC-2"]);
        expect(lineItemBookingRefs("CC-1")).toEqual([]);
        expect(lineItemBookingRefs(null)).toEqual([]);
    });
});
