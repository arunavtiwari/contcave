import "server-only";

import type { InvoiceDocumentType, PaymentVoucherType, Prisma } from "@prisma/client";

import { CUSTOMER_INVOICE_TYPES, invoiceableTransactionWhere } from "@/lib/invoice/documentTypes";
import { isDamageCharge } from "@/lib/payout/fyGross";
import prisma from "@/lib/prismadb";
import { refundsAwaitingConfirmationWhere, refundsMissingDocumentsWhere } from "@/lib/refund/records";

/** How long a document may take before it counts as not generated: issuing jobs run within minutes, the booking-end sweep hourly. */
const STORED_GRACE_MS = 10 * 60 * 1000;
const MISSING_GRACE_MS = 60 * 60 * 1000;

export type GenerationFailure = {
    id: string;
    /**
     * `invoice`/`voucher`: a row exists without its PDF. `booking`: an ended booking has no customer invoice. `payment`: a paid
     * V2 payment has no voucher. `refund`: a refund went through without its refund voucher or credit note. `refundPending`:
     * Cashfree hasn't confirmed a refund yet (the sweep reconciles it; nothing to retry here).
     */
    kind: "invoice" | "voucher" | "booking" | "payment" | "refund" | "refundPending";
    number: string;
    documentType: InvoiceDocumentType | PaymentVoucherType;
    recipientName: string;
    bookingId: string | null;
    amount: number;
    createdAt: string;
};

const nameOf = (user: { name: string | null; email: string | null }) => user.name || user.email || "Recipient";

const invoiceWithoutPdf = (since: Date) => ({ createdAt: { lt: since }, invoiceUrl: "" }) satisfies Prisma.InvoiceWhereInput;
const voucherWithoutPdf = (since: Date) => ({ createdAt: { lt: since }, voucherUrl: "" }) satisfies Prisma.PaymentVoucherWhereInput;

const v2 = { invoiceFlow: "V2", markedForDeletion: { not: true } } satisfies Prisma.ReservationWhereInput;

/** Plan 11: a V2 booking that ended, or was cancelled keeping a fee, with paid supplies and no customer invoice. */
const endedWithoutInvoice = (before: Date) => ({
    ...v2,
    OR: [
        { status: "COMPLETED", completedAt: { lt: before } },
        { status: "NO_SHOW", noShowAt: { lt: before } },
        { status: { in: ["CANCELLED", "PARTIALLY_REFUNDED"] }, cancelledAt: { lt: before } },
    ],
    Transaction: { some: invoiceableTransactionWhere },
    invoices: { none: { documentType: { in: CUSTOMER_INVOICE_TYPES } } },
}) satisfies Prisma.ReservationWhereInput;

/** A paid V2 payment with no receipt voucher (or damage receipt for a damage charge). */
const paidWithoutVoucher = (before: Date) => ({
    status: { in: ["SUCCESS", "REFUNDED"] },
    createdAt: { lt: before },
    reservation: { is: v2 },
    paymentVouchers: { none: { voucherType: { in: ["RECEIPT_VOUCHER", "DAMAGE_RECEIPT"] } } },
}) satisfies Prisma.TransactionWhereInput;

const thresholds = (now: Date) => ({ stored: new Date(now.getTime() - STORED_GRACE_MS), missing: new Date(now.getTime() - MISSING_GRACE_MS) });

/** Documents that failed to generate, newest first, up to `take` of each kind (the Failures tab merges and pages them). */
export async function findGenerationFailures(take: number, now = new Date()): Promise<GenerationFailure[]> {
    const since = thresholds(now);
    const [invoices, vouchers, bookings, payments, refunds] = await Promise.all([
        prisma.invoice.findMany({
            where: invoiceWithoutPdf(since.stored),
            select: { id: true, invoiceNumber: true, documentType: true, totalAmount: true, createdAt: true, user: { select: { name: true, email: true } }, reservation: { select: { bookingId: true } } },
            orderBy: { createdAt: "desc" },
            take,
        }),
        prisma.paymentVoucher.findMany({
            where: voucherWithoutPdf(since.stored),
            select: { id: true, voucherNumber: true, voucherType: true, amount: true, createdAt: true, user: { select: { name: true, email: true } }, reservation: { select: { bookingId: true } } },
            orderBy: { createdAt: "desc" },
            take,
        }),
        prisma.reservation.findMany({
            where: endedWithoutInvoice(since.missing),
            select: { id: true, bookingId: true, totalPrice: true, updatedAt: true, sellerType: true, user: { select: { name: true, email: true } } },
            orderBy: { updatedAt: "desc" },
            take,
        }),
        prisma.transaction.findMany({
            where: paidWithoutVoucher(since.missing),
            select: { id: true, amount: true, purpose: true, metadata: true, createdAt: true, bookingId: true, user: { select: { name: true, email: true } }, reservation: { select: { bookingId: true } } },
            orderBy: { createdAt: "desc" },
            take,
        }),
        prisma.paymentRefund.findMany({
            where: { OR: [refundsMissingDocumentsWhere, refundsAwaitingConfirmationWhere] },
            select: { id: true, status: true, amount: true, createdAt: true, reservationId: true },
            orderBy: { createdAt: "desc" },
            take,
        }),
    ]);
    const refundBookings = refunds.length
        ? await prisma.reservation.findMany({ where: { id: { in: [...new Set(refunds.map((refund) => refund.reservationId))] } }, select: { id: true, bookingId: true, user: { select: { name: true, email: true } } } })
        : [];

    return [
        ...invoices.map((invoice): GenerationFailure => ({
            id: invoice.id,
            kind: "invoice",
            number: invoice.invoiceNumber,
            documentType: invoice.documentType,
            recipientName: nameOf(invoice.user),
            bookingId: invoice.reservation?.bookingId ?? null,
            amount: invoice.totalAmount,
            createdAt: invoice.createdAt.toISOString(),
        })),
        ...vouchers.map((voucher): GenerationFailure => ({
            id: voucher.id,
            kind: "voucher",
            number: voucher.voucherNumber,
            documentType: voucher.voucherType,
            recipientName: nameOf(voucher.user),
            bookingId: voucher.reservation?.bookingId ?? null,
            amount: voucher.amount,
            createdAt: voucher.createdAt.toISOString(),
        })),
        ...bookings.map((booking): GenerationFailure => ({
            id: booking.id,
            kind: "booking",
            number: "Not issued",
            documentType: booking.sellerType === "STUDIO" ? "CUSTOMER_STUDIO_TAX_INVOICE" : "CUSTOMER_ARKANET_TAX_INVOICE",
            recipientName: nameOf(booking.user),
            bookingId: booking.bookingId,
            amount: booking.totalPrice,
            createdAt: booking.updatedAt.toISOString(),
        })),
        ...payments.map((payment): GenerationFailure => ({
            id: payment.id,
            kind: "payment",
            number: "Not issued",
            documentType: isDamageCharge(payment) ? "DAMAGE_RECEIPT" : "RECEIPT_VOUCHER",
            recipientName: nameOf(payment.user),
            bookingId: payment.reservation?.bookingId ?? payment.bookingId,
            amount: payment.amount,
            createdAt: payment.createdAt.toISOString(),
        })),
        ...refunds.map((refund): GenerationFailure => {
            const booking = refundBookings.find((candidate) => candidate.id === refund.reservationId);
            return {
                id: refund.id,
                kind: refund.status === "PENDING" ? "refundPending" : "refund",
                number: "Not issued",
                documentType: "REFUND_VOUCHER",
                recipientName: booking ? nameOf(booking.user) : "Customer",
                bookingId: booking?.bookingId ?? null,
                amount: refund.amount,
                createdAt: refund.createdAt.toISOString(),
            };
        }),
    ];
}

export async function countGenerationFailures(now = new Date()) {
    const since = thresholds(now);
    const counts = await Promise.all([
        prisma.invoice.count({ where: invoiceWithoutPdf(since.stored) }),
        prisma.paymentVoucher.count({ where: voucherWithoutPdf(since.stored) }),
        prisma.reservation.count({ where: endedWithoutInvoice(since.missing) }),
        prisma.transaction.count({ where: paidWithoutVoucher(since.missing) }),
        prisma.paymentRefund.count({ where: { OR: [refundsMissingDocumentsWhere, refundsAwaitingConfirmationWhere] } }),
    ]);
    return counts.reduce((sum, count) => sum + count, 0);
}
