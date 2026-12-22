import "server-only";

import { gstStateLabel } from "@/constants/gstStateCodes";
import { creditNoteReasonText, manualCreditNoteAmounts,type ManualCreditNoteInput } from "@/lib/admin/manualCreditNoteForm";
import { UserFacingError } from "@/lib/errors";
import { getAnnualReturnFiledAt } from "@/lib/invoice/annualReturn";
import { isFinancialCreditNote } from "@/lib/invoice/creditNote";
import { customerBilling } from "@/lib/invoice/customerSnapshot";
import { CUSTOMER_INVOICE_TYPES, invoiceCoveredTransactionIds } from "@/lib/invoice/documentTypes";
import { getFinancialYear } from "@/lib/invoice/financialYear";
import { isV2 } from "@/lib/invoice/flow";
import { InvoiceService } from "@/lib/invoice/service";
import { isIntraState, taxHeadFor } from "@/lib/invoice/taxHead";
import { roundMoney } from "@/lib/money";
import { payoutTransactionSelect } from "@/lib/payout/transactionPayout";
import prisma from "@/lib/prismadb";
import { CancellationService } from "@/lib/reservation/cancellation";
import { auditService } from "@/lib/security/audit";
import { manualRefundFrom } from "@/schemas/reservation";

/** Manual credit notes issued without a refund carry this in their idempotency key, so a payment's credited amount can be summed. */
const MANUAL_KEY = "manual-";

const invoiceInclude = {
    reservation: {
        select: {
            id: true,
            bookingId: true,
            invoiceFlow: true,
            sellerType: true,
            sellerGstin: true,
            billingSnapshot: true,
            billingDetail: { select: { companyName: true, gstin: true, billingAddress: true } },
            listing: { select: { userId: true, propertyStateCode: true } },
        },
    },
} as const;

async function loadInvoice(invoiceId: string) {
    const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId }, include: invoiceInclude });
    if (!invoice?.reservation || !CUSTOMER_INVOICE_TYPES.includes(invoice.documentType) || !invoice.invoiceUrl) {
        throw new UserFacingError("Pick an issued tax invoice or supplementary invoice", 404);
    }
    if (!isV2(invoice.reservation)) throw new UserFacingError("Credit notes here are only for bookings on the new invoicing flow");
    return invoice as typeof invoice & { reservation: NonNullable<typeof invoice.reservation> };
}

type LoadedInvoice = Awaited<ReturnType<typeof loadInvoice>>;

async function creditedTotal(invoiceId: string) {
    const credited = await prisma.invoice.aggregate({ where: { linkedInvoiceId: invoiceId, documentType: "CREDIT_NOTE" }, _sum: { totalAmount: true } });
    return roundMoney(credited._sum.totalAmount ?? 0);
}

/** The same deadline test `issueCreditNote` applies: after it, the credit note carries no GST. */
async function isFinancialNow(invoice: LoadedInvoice) {
    const invoiceDate = invoice.issuedAt ?? invoice.createdAt;
    const annualReturn = invoice.reservation.sellerType === "STUDIO"
        ? await getAnnualReturnFiledAt(invoice.sellerGstin ?? invoice.reservation.sellerGstin ?? "", getFinancialYear(invoiceDate))
        : null;
    return isFinancialCreditNote(invoiceDate, new Date(), annualReturn);
}

/** The invoice's payments with what each has left: paid, less refunds and earlier manual credits without a refund. */
async function coveredPayments(invoice: LoadedInvoice) {
    const ids = invoiceCoveredTransactionIds(invoice);
    const [payments, manualCredits] = await Promise.all([
        prisma.transaction.findMany({ where: { id: { in: ids }, status: "SUCCESS" }, select: { ...payoutTransactionSelect, cfOrderId: true, payoutDoneAt: true, payoutSplitAt: true } }),
        prisma.invoice.findMany({
            where: { documentType: "CREDIT_NOTE", transactionId: { in: ids }, idempotencyKey: { contains: `:${MANUAL_KEY}` } },
            select: { transactionId: true, totalAmount: true },
        }),
    ]);
    return payments.map((payment) => {
        const credited = roundMoney(manualCredits.filter((credit) => credit.transactionId === payment.id).reduce((sum, credit) => sum + credit.totalAmount, 0));
        return { ...payment, manualCredited: credited, remaining: roundMoney(payment.amount - (payment.refundedAmount ?? 0) - credited) };
    });
}

export type CreditNoteTarget = {
    invoiceId: string;
    number: string;
    issuedAt: string | null;
    total: number;
    credited: number;
    remaining: number;
    seller: string;
    placeOfSupply: string;
    refundable: number;
    /** Paid offline: a refund is returned outside Cashfree, so staff record how. */
    manualRefund: boolean;
};

const unpaidOut = <T extends { payoutSplitAt: Date | null }>(payments: T[]) => payments.filter((payment) => !payment.payoutSplitAt);

/** A booking's issued tax and supplementary invoices a credit note can be raised against (plan 11.2: pick the booking, then the invoice). */
export async function creditNoteTargets(bookingId: string) {
    const reservation = await prisma.reservation.findUnique({
        where: { bookingId: bookingId.trim() },
        select: {
            id: true,
            bookingId: true,
            invoiceFlow: true,
            user: { select: { name: true, email: true } },
            listing: { select: { title: true } },
            invoices: {
                where: { documentType: { in: CUSTOMER_INVOICE_TYPES }, invoiceUrl: { not: "" } },
                orderBy: { issuedAt: "asc" },
                select: { id: true },
            },
        },
    });
    if (!reservation) throw new UserFacingError("No booking has that ID", 404);
    if (!isV2(reservation)) throw new UserFacingError("Credit notes here are only for bookings on the new invoicing flow");

    const targets = await Promise.all(reservation.invoices.map(async ({ id }): Promise<CreditNoteTarget> => {
        const invoice = await loadInvoice(id);
        const [credited, payments] = await Promise.all([creditedTotal(id), coveredPayments(invoice)]);
        return {
            invoiceId: id,
            number: invoice.invoiceNumber,
            issuedAt: invoice.issuedAt?.toISOString() ?? null,
            total: invoice.totalAmount,
            credited,
            remaining: roundMoney(invoice.totalAmount - credited),
            seller: invoice.sellerLegalName && invoice.sellerGstin ? `${invoice.sellerLegalName} (${invoice.sellerGstin})` : "Seller",
            placeOfSupply: invoice.placeOfSupplyStateCode ? gstStateLabel(invoice.placeOfSupplyStateCode) : "",
            refundable: roundMoney(unpaidOut(payments).reduce((sum, payment) => sum + Math.max(0, payment.amount - (payment.refundedAmount ?? 0)), 0)),
            manualRefund: unpaidOut(payments).some((payment) => !payment.cfOrderId && payment.amount > (payment.refundedAmount ?? 0)),
        };
    }));
    return {
        bookingId: reservation.bookingId,
        customer: reservation.user.name || reservation.user.email || "Customer",
        studio: reservation.listing.title,
        invoices: targets,
    };
}

export type CreditNotePreview = {
    invoiceNumber: string;
    seller: string;
    placeOfSupply: string;
    taxableValue: number;
    cgst: number;
    sgst: number;
    sgstLabel: "SGST" | "UTGST";
    igst: number;
    total: number;
    remainingAfter: number;
    financial: boolean;
    businessCustomer: boolean;
    refund: boolean;
};

/** Exactly what `issue` will store: same seller, place of supply and tax split as the invoice, capped at what is left of it. */
export async function previewManualCreditNote(input: ManualCreditNoteInput): Promise<CreditNotePreview> {
    const invoice = await loadInvoice(input.invoiceId);
    const head = invoice.sellerStateCode && invoice.placeOfSupplyStateCode ? taxHeadFor(invoice.sellerStateCode, invoice.placeOfSupplyStateCode) : "IGST";
    const financial = await isFinancialNow(invoice);
    const { total, tax } = manualCreditNoteAmounts(input.taxableAmount, { intraState: isIntraState(head), financial });
    const remaining = roundMoney(invoice.totalAmount - await creditedTotal(invoice.id));
    if (total > remaining) {
        throw new UserFacingError(`Only ₹${remaining.toFixed(2)} of ${invoice.invoiceNumber} is left to credit, GST included`);
    }
    if (input.refund) {
        const payments = await coveredPayments(invoice);
        if (payments.some((payment) => payment.payoutSplitAt)) throw new UserFacingError("The studio has already been paid for this invoice, so this credit can't be refunded here");
        const refundable = roundMoney(payments.reduce((sum, payment) => sum + Math.max(0, payment.amount - (payment.refundedAmount ?? 0)), 0));
        if (total > refundable) throw new UserFacingError(`Only ₹${refundable.toFixed(2)} of this invoice's payments is left to refund`);
    }
    return {
        invoiceNumber: invoice.invoiceNumber,
        seller: invoice.sellerLegalName && invoice.sellerGstin ? `${invoice.sellerLegalName} (${invoice.sellerGstin})` : "Seller",
        placeOfSupply: invoice.placeOfSupplyStateCode ? gstStateLabel(invoice.placeOfSupplyStateCode) : "",
        taxableValue: tax.taxableValue,
        cgst: tax.cgstAmount,
        sgst: tax.sgstAmount,
        sgstLabel: head === "CGST_UTGST" ? "UTGST" : "SGST",
        igst: tax.igstAmount,
        total,
        remainingAfter: roundMoney(remaining - total),
        financial,
        businessCustomer: !financial && Boolean(customerBilling(invoice.reservation)),
        refund: input.refund,
    };
}

/** A credit without a refund is recorded against the invoice payment with the most left; the monthly commission documents count it from there (plan 8). */
async function creditWithoutRefund(invoice: LoadedInvoice, total: number, reason: string, { idempotencyKey, sendEmail }: { idempotencyKey: string; sendEmail: boolean }) {
    const payment = (await coveredPayments(invoice)).sort((a, b) => b.remaining - a.remaining)[0];
    if (!payment || total > payment.remaining) {
        throw new UserFacingError("A credit without a refund must fit within one of the invoice's payments; split it into smaller credit notes");
    }
    const creditNote = await InvoiceService.issueCreditNote({ invoiceId: invoice.id, transactionId: payment.id, amount: total, reason, refundKey: `${MANUAL_KEY}${idempotencyKey}`, emailSkipped: !sendEmail });
    return [creditNote.id];
}

/** Issues a previewed manual credit note (plan 11.2): never editable afterwards, audited, emailed unless skipped. */
export async function issueManualCreditNote(input: ManualCreditNoteInput & { idempotencyKey: string }, actorId: string) {
    const preview = await previewManualCreditNote(input);
    const invoice = await loadInvoice(input.invoiceId);
    const reason = creditNoteReasonText(input);

    const refund = input.refund
        ? await CancellationService.refund({
              reservationId: invoice.reservation.id,
              amount: preview.total,
              reason,
              actorId,
              transactionIds: invoiceCoveredTransactionIds(invoice),
              email: input.sendEmail,
              idempotencyKey: input.idempotencyKey,
              manualRefund: manualRefundFrom(input),
          })
        : null;
    const refundPending = Boolean(refund && refund.pending > 0);
    const creditNoteIds = refund?.creditNoteIds ?? await creditWithoutRefund(invoice, preview.total, reason, input);
    if (creditNoteIds.length === 0 && !refundPending) throw new UserFacingError("The refund went through but its credit note couldn't be issued; it is listed under Failures");

    if (input.sendEmail && !input.refund) {
        await Promise.allSettled(creditNoteIds.map((id: string) => InvoiceService.sendInvoiceEmail(id)));
    }
    const issued = await prisma.invoice.findMany({ where: { id: { in: creditNoteIds } }, select: { id: true, invoiceNumber: true } });
    await Promise.all(issued.map((creditNote) => auditService.log({
        userId: actorId,
        action: "CREDIT_NOTE_ISSUED_MANUALLY",
        resource: "Invoice",
        resourceId: creditNote.id,
        metadata: {
            creditNote: creditNote.invoiceNumber,
            linkedInvoice: invoice.invoiceNumber,
            bookingId: invoice.reservation.bookingId,
            reason: input.reason,
            details: input.details,
            taxableAmount: preview.taxableValue,
            total: preview.total,
            refunded: input.refund,
            manualRefundMode: input.refund ? input.manualRefundMode ?? null : null,
            manualRefundReference: input.refund ? input.manualRefundReference ?? null : null,
            emailed: input.sendEmail,
            financial: preview.financial,
        },
    })));
    return { creditNotes: issued.map((creditNote) => creditNote.invoiceNumber), refundPending };
}
