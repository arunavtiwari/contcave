import "server-only";

import type { InvoiceDocumentType, InvoicePartyType, PaymentVoucherType, Prisma } from "@prisma/client";
import { formatInTimeZone } from "date-fns-tz";

import { ARKANET_VENTURES_GST } from "@/constants/gst";
import { DOCUMENT_TYPE_LABELS } from "@/lib/admin/documentLabels";
import { monthPeriod } from "@/lib/admin/financeMonth";
import {
    type AdvanceDocument,
    advanceSummary,
    gstr1B2b,
    gstr1B2c,
    gstr1EcoSupplies,
    type Gstr1Kind,
    gstr1ManualReview,
    invoiceStoredTax,
    REGISTER_HEADERS,
    type RegisterDocument,
    registerRow,
    reverseChargeDue,
    type ReverseChargeEntry,
    storedTax,
    supplierReturn,
    supplierSupply,
    tcsByState,
    tdsByPan,
} from "@/lib/admin/registerSummary";
import { getTcsGstins } from "@/lib/admin/tcsGstinSettings";
import type { CsvSection } from "@/lib/csv";
import { recipientReversalPending } from "@/lib/invoice/creditNote";
import { CUSTOMER_INVOICE_TYPES, invoiceCoveredTransactionIds } from "@/lib/invoice/documentTypes";
import { IST_TIME_ZONE } from "@/lib/invoice/financialYear";
import { contcaveGstinIn } from "@/lib/invoice/reverseCharge";
import { decryptOwnerGstProfile, ownerGstSelect } from "@/lib/payment-details";
import { reverseChargePayoutOf } from "@/lib/payment-voucher/payoutVoucher";
import { individualTdsOwed, isIndividualPan, panFromGstin, transactionPayoutBreakdown } from "@/lib/payout/breakdown";
import { panFyTdsPosition } from "@/lib/payout/transactionPayout";
import { hasValidGST } from "@/lib/payout/utils";
import prisma from "@/lib/prismadb";

const NEGATIVE_TYPES = new Set<InvoiceDocumentType | PaymentVoucherType>(["CREDIT_NOTE", "REFUND_VOUCHER"]);
const OWNER_DOCUMENT_TYPES = new Set<InvoiceDocumentType>(["OWNER_MONTHLY_COMMISSION_INVOICE", "OWNER_MONTHLY_BILL_OF_SUPPLY", "OWNER_MONTHLY_SELF_INVOICE"]);
const GSTR1_INVOICE_TYPES = new Set<InvoiceDocumentType>([...CUSTOMER_INVOICE_TYPES, "OWNER_MONTHLY_COMMISSION_INVOICE"]);

type InvoiceKind = { documentType: InvoiceDocumentType; recipientType: InvoicePartyType; financialCreditNote: boolean | null; reverseCharge: boolean | null };

/** Credit notes say when they carry no GST, reduce an owner's commission invoice or self-invoice, or wait for a business customer to reverse its credit. */
function invoiceTypeLabel(invoice: InvoiceKind) {
    if (invoice.documentType !== "CREDIT_NOTE") return DOCUMENT_TYPE_LABELS[invoice.documentType];
    const label = invoice.reverseCharge ? "Self-invoice credit note" : invoice.recipientType === "OWNER" ? "Commission credit note" : "Credit note";
    return invoice.financialCreditNote ? `Financial ${label.toLowerCase()} (no GST)` : label;
}

function gstr1Kind(invoice: InvoiceKind): Gstr1Kind {
    if (invoice.documentType === "CREDIT_NOTE") return invoice.financialCreditNote || invoice.reverseCharge ? "other" : "creditNote";
    return GSTR1_INVOICE_TYPES.has(invoice.documentType) ? "invoice" : "other";
}

const CONTCAVE = { name: ARKANET_VENTURES_GST.companyName, gstin: ARKANET_VENTURES_GST.gstin, stateCode: ARKANET_VENTURES_GST.stateCode };

const ownerSelect = { id: true, name: true, paymentDetails: { select: ownerGstSelect } } satisfies Prisma.UserSelect;
const listingSelect = { title: true, propertyStateCode: true, user: { select: ownerSelect } } satisfies Prisma.ListingSelect;
const reservationSelect = {
    bookingId: true,
    billingSnapshot: true,
    billingDetail: { select: { gstin: true } },
    user: { select: { name: true } },
    listing: { select: listingSelect },
} satisfies Prisma.ReservationSelect;

type Owner = Prisma.UserGetPayload<{ select: typeof ownerSelect }>;
type Party = { name: string; gstin: string; stateCode: string | null };

const istDate = (value: Date | null) => (value ? formatInTimeZone(value, IST_TIME_ZONE, "yyyy-MM-dd") : "");

function customerGstin(reservation: { billingSnapshot: Prisma.JsonValue; billingDetail: { gstin: string } | null } | null) {
    const snapshot = reservation?.billingSnapshot as { gstin?: unknown } | null;
    return (typeof snapshot?.gstin === "string" ? snapshot.gstin : reservation?.billingDetail?.gstin) || "";
}

/** Legacy documents store no seller: it is derived from the owner's current GST profile, decrypted once per owner. */
function ownerParty(owners: Map<string, Party>, owner: Owner): Party {
    const cached = owners.get(owner.id);
    if (cached) return cached;
    const details = decryptOwnerGstProfile(owner.paymentDetails);
    const gstin = hasValidGST(details) ? details?.gstin?.trim().toUpperCase() || "" : "";
    const party = { name: details?.companyName || owner.name || "Studio owner", gstin, stateCode: gstin.slice(0, 2) || null };
    owners.set(owner.id, party);
    return party;
}

function legacyInvoiceParties(documentType: InvoiceDocumentType, parties: { studio: () => Party; owner: () => Party; customer: Party }): [Party, Party] {
    if (documentType === "CUSTOMER_STUDIO_TAX_INVOICE") return [parties.studio(), parties.customer];
    if (documentType === "OWNER_MONTHLY_COMMISSION_INVOICE") return [CONTCAVE, parties.owner()];
    if (documentType === "OWNER_MONTHLY_BILL_OF_SUPPLY") return [parties.owner(), CONTCAVE];
    return [CONTCAVE, parties.customer];
}

const invoiceSelect = {
    invoiceNumber: true,
    issuedAt: true,
    documentType: true,
    recipientType: true,
    taxableValue: true,
    amount: true,
    cgstAmount: true,
    sgstAmount: true,
    igstAmount: true,
    totalAmount: true,
    sellerGstin: true,
    sellerLegalName: true,
    sellerStateCode: true,
    placeOfSupplyStateCode: true,
    recipientGstin: true,
    reverseCharge: true,
    financialCreditNote: true,
    pendingRecipientReversal: true,
    reversalRecordedAt: true,
    recipientReversedAt: true,
    transactionId: true,
    transactionIds: true,
    user: { select: ownerSelect },
    reservation: { select: reservationSelect },
} satisfies Prisma.InvoiceSelect;

type InvoiceSource = Prisma.InvoiceGetPayload<{ select: typeof invoiceSelect }>;

async function loadDocuments(period: { start: Date; end: Date }) {
    const issued = { issuedAt: { gte: period.start, lte: period.end } };
    return await Promise.all([
        prisma.invoice.findMany({ where: issued, orderBy: { issuedAt: "asc" }, select: invoiceSelect }),
        prisma.paymentVoucher.findMany({
            where: issued,
            orderBy: { issuedAt: "asc" },
            select: {
                voucherNumber: true,
                issuedAt: true,
                voucherType: true,
                amount: true,
                transactionId: true,
                sellerGstin: true,
                sellerLegalName: true,
                sellerStateCode: true,
                placeOfSupplyStateCode: true,
                reverseCharge: true,
                taxableValue: true,
                cgstAmount: true,
                sgstAmount: true,
                igstAmount: true,
                user: { select: { name: true } },
                reservation: { select: { bookingId: true, billingSnapshot: true, billingDetail: { select: { gstin: true } }, listing: { select: { propertyStateCode: true } } } },
                transaction: { select: { bookingId: true, listing: { select: { propertyStateCode: true } } } },
            },
        }),
        prisma.invoice.findMany({
            where: { documentType: "CREDIT_NOTE", pendingRecipientReversal: true, reversalRecordedAt: { gte: period.start, lte: period.end } },
            orderBy: { reversalRecordedAt: "asc" },
            select: invoiceSelect,
        }),
    ]);
}

type Loaded = Awaited<ReturnType<typeof loadDocuments>>;

function invoiceDocuments(invoices: InvoiceSource[], owners: Map<string, Party>): RegisterDocument[] {
    return invoices.map((invoice) => {
        const listing = invoice.reservation?.listing;
        const toOwner = invoice.recipientType === "OWNER" || OWNER_DOCUMENT_TYPES.has(invoice.documentType);
        const customer: Party = { name: invoice.reservation?.user.name || invoice.user.name || "Customer", gstin: customerGstin(invoice.reservation), stateCode: null };
        const owner = () => ({ ...ownerParty(owners, invoice.user), ...(invoice.recipientGstin ? { gstin: invoice.recipientGstin } : {}) });
        const [seller, party] = invoice.reverseCharge
            ? [{ name: invoice.sellerLegalName ?? "", gstin: "", stateCode: invoice.sellerStateCode }, { ...CONTCAVE, gstin: invoice.recipientGstin ?? "" }]
            : invoice.sellerGstin && invoice.sellerLegalName
            ? [{ name: invoice.sellerLegalName, gstin: invoice.sellerGstin, stateCode: invoice.sellerStateCode }, toOwner ? owner() : customer]
            : legacyInvoiceParties(invoice.documentType, {
                  studio: () => (listing ? ownerParty(owners, listing.user) : { name: "Studio", gstin: "", stateCode: null }),
                  owner,
                  customer,
              });
        return {
            number: invoice.invoiceNumber,
            date: istDate(invoice.issuedAt),
            type: invoiceTypeLabel(invoice),
            gstr1: gstr1Kind(invoice),
            seller,
            placeOfSupplyStateCode: invoice.placeOfSupplyStateCode ?? listing?.propertyStateCode ?? null,
            bookingId: invoice.reservation?.bookingId || "",
            party,
            reverseCharge: Boolean(invoice.reverseCharge),
            tax: invoiceStoredTax(invoice),
            total: invoice.totalAmount,
            negative: NEGATIVE_TYPES.has(invoice.documentType),
            reversalPending: recipientReversalPending(invoice),
            reversalRecordedOn: istDate(invoice.reversalRecordedAt),
            customerReversedOn: istDate(invoice.recipientReversedAt),
        };
    });
}

function voucherDocuments(vouchers: Loaded[1]): RegisterDocument[] {
    return vouchers.map((voucher) => {
        const reverseCharge = Boolean(voucher.reverseCharge);
        const stored = Boolean((voucher.sellerGstin || reverseCharge) && voucher.sellerLegalName);
        const listing = voucher.reservation?.listing ?? voucher.transaction?.listing;
        return {
            number: voucher.voucherNumber,
            date: istDate(voucher.issuedAt),
            type: DOCUMENT_TYPE_LABELS[voucher.voucherType],
            gstr1: "other",
            seller: stored ? { name: voucher.sellerLegalName!, gstin: voucher.sellerGstin ?? "", stateCode: voucher.sellerStateCode } : CONTCAVE,
            placeOfSupplyStateCode: voucher.placeOfSupplyStateCode ?? listing?.propertyStateCode ?? null,
            bookingId: voucher.reservation?.bookingId || voucher.transaction?.bookingId || "",
            party: reverseCharge
                ? { ...CONTCAVE, gstin: contcaveGstinIn(voucher.sellerStateCode ?? "") ?? "" }
                : { name: voucher.user.name || "Customer", gstin: customerGstin(voucher.reservation ?? null) },
            reverseCharge,
            tax: stored && voucher.taxableValue != null ? storedTax({ ...voucher, taxableValue: voucher.taxableValue }) : null,
            total: voucher.amount,
            negative: NEGATIVE_TYPES.has(voucher.voucherType),
            reversalPending: false,
            reversalRecordedOn: "",
            customerReversedOn: "",
        };
    });
}

/** Documents whose tax counts in this month's GSTR-1: everything issued in it, except credit notes still waiting for the customer's reversal, plus those whose reversal was recorded in it. */
const taxCountsNow = (invoices: InvoiceSource[], released: InvoiceSource[]) => [
    ...invoices.filter((invoice) => !(invoice.documentType === "CREDIT_NOTE" && invoice.pendingRecipientReversal)),
    ...released,
];

const advanceDocument = (voucher: {
    transactionId: string | null;
    issuedAt: Date | null;
    sellerGstin: string | null;
    placeOfSupplyStateCode: string | null;
    taxableValue: number | null;
    gstAmount?: number | null;
    cgstAmount: number | null;
    sgstAmount: number | null;
    igstAmount: number | null;
}): AdvanceDocument[] =>
    voucher.transactionId && voucher.issuedAt && voucher.sellerGstin && voucher.placeOfSupplyStateCode && voucher.taxableValue != null
        ? [{
              transactionId: voucher.transactionId,
              issuedAt: voucher.issuedAt,
              sellerGstin: voucher.sellerGstin,
              placeOfSupplyStateCode: voucher.placeOfSupplyStateCode,
              taxable: voucher.taxableValue,
              tax: voucher.gstAmount ?? (voucher.cgstAmount ?? 0) + (voucher.sgstAmount ?? 0) + (voucher.igstAmount ?? 0),
          }]
        : [];

const advanceSelect = {
    transactionId: true,
    issuedAt: true,
    sellerGstin: true,
    placeOfSupplyStateCode: true,
    taxableValue: true,
    gstAmount: true,
    cgstAmount: true,
    sgstAmount: true,
    igstAmount: true,
} satisfies Prisma.PaymentVoucherSelect;

/** GSTR-1 table 11 inputs: V2 receipt and refund vouchers (they store their tax) and when each advance was invoiced. */
async function advances(period: { start: Date; end: Date }, invoices: InvoiceSource[]) {
    const v2 = { sellerGstin: { not: null } };
    const [receiptsInMonth, refundsInMonth] = await Promise.all([
        prisma.paymentVoucher.findMany({ where: { voucherType: "RECEIPT_VOUCHER", issuedAt: { gte: period.start, lte: period.end }, ...v2 }, select: advanceSelect }),
        prisma.paymentVoucher.findMany({ where: { voucherType: "REFUND_VOUCHER", issuedAt: { gte: period.start, lte: period.end }, ...v2 }, select: { transactionId: true } }),
    ]);
    const invoicedThisMonth = invoices
        .filter((invoice) => CUSTOMER_INVOICE_TYPES.includes(invoice.documentType))
        .flatMap((invoice) => invoiceCoveredTransactionIds(invoice));
    const transactionIds = [...new Set([
        ...invoicedThisMonth,
        ...[...receiptsInMonth, ...refundsInMonth].flatMap((voucher) => (voucher.transactionId ? [voucher.transactionId] : [])),
    ])];
    if (transactionIds.length === 0) return [];

    const [earlierReceipts, refunds, coveringInvoices] = await Promise.all([
        prisma.paymentVoucher.findMany({
            where: { voucherType: "RECEIPT_VOUCHER", transactionId: { in: transactionIds }, issuedAt: { lt: period.start }, ...v2 },
            select: advanceSelect,
        }),
        prisma.paymentVoucher.findMany({
            where: { voucherType: "REFUND_VOUCHER", transactionId: { in: transactionIds }, issuedAt: { lte: period.end }, ...v2 },
            select: advanceSelect,
        }),
        prisma.invoice.findMany({
            where: {
                documentType: { in: CUSTOMER_INVOICE_TYPES },
                issuedAt: { lte: period.end },
                OR: [{ transactionId: { in: transactionIds } }, { transactionIds: { hasSome: transactionIds } }],
            },
            select: { issuedAt: true, transactionId: true, transactionIds: true },
        }),
    ]);
    const invoicedAt = new Map<string, Date>();
    for (const invoice of coveringInvoices) {
        if (!invoice.issuedAt) continue;
        for (const id of invoiceCoveredTransactionIds(invoice)) {
            const current = invoicedAt.get(id);
            if (!current || invoice.issuedAt < current) invoicedAt.set(id, invoice.issuedAt);
        }
    }
    return advanceSummary({
        period,
        receipts: [...receiptsInMonth, ...earlierReceipts].flatMap(advanceDocument),
        refunds: refunds.flatMap(advanceDocument),
        invoicedAt,
    });
}

const customerCreditNoteWhere = {
    documentType: "CREDIT_NOTE",
    recipientType: { not: "OWNER" },
    OR: [{ financialCreditNote: false }, { financialCreditNote: null }, { financialCreditNote: { isSet: false } }],
} satisfies Prisma.InvoiceWhereInput;

const isCustomerCreditNote = (invoice: InvoiceKind) => invoice.documentType === "CREDIT_NOTE" && invoice.recipientType !== "OWNER" && !invoice.financialCreditNote;

const supplierPaymentSelect = {
    id: true,
    amount: true,
    status: true,
    refundedAmount: true,
    metadata: true,
    sellerPan: true,
    reservation: { select: { sellerGstin: true, sellerLegalName: true, startDate: true, completedAt: true, noShowAt: true, cancelledAt: true, listing: { select: { userId: true, user: { select: { name: true } } } } } },
} satisfies Prisma.TransactionSelect;

type SupplierPayment = Prisma.TransactionGetPayload<{ select: typeof supplierPaymentSelect }>;

/** The studio behind a payment: the GST studio that sold it, or the non-GST studio ContCave bought it from (no GSTIN, so TDS only). */
function supplierOf(payment: SupplierPayment) {
    const breakdown = transactionPayoutBreakdown(payment.metadata);
    if (breakdown?.model === "B_PRINCIPAL") {
        return { breakdown, supplier: { supplierGstin: "", supplierStateCode: "", pan: payment.sellerPan ?? "", supplierName: payment.reservation?.listing.user.name || "Studio" } };
    }
    const gstin = payment.reservation?.sellerGstin;
    if (!breakdown || !gstin) return null;
    return {
        breakdown,
        supplier: {
            supplierGstin: gstin,
            supplierStateCode: breakdown.supplierStateCode ?? gstin.slice(0, 2),
            pan: payment.sellerPan ?? panFromGstin(gstin) ?? "",
            supplierName: payment.reservation?.sellerLegalName || "Studio",
        },
    };
}

/** When the supply was made: the session's date, however late the booking was marked complete, or the cancellation that kept a fee. */
const supplyDate = ({ reservation }: SupplierPayment) => (reservation?.completedAt || reservation?.noShowAt ? reservation.startDate : reservation?.cancelledAt ?? null);

/** When the booking ended and its payout fell due, which is when TDS is deducted. */
const endedAt = ({ reservation }: SupplierPayment) => reservation?.completedAt ?? reservation?.noShowAt ?? reservation?.cancelledAt ?? null;

const creditNoteTaxable = (note: { taxableValue: number | null; amount: number }) => note.taxableValue ?? note.amount;

/**
 * TCS (GST studios only) and TDS on V2 payments whose booking has ended: TCS in the month of the session, when the
 * supply was made, and TDS in the month the booking ended. Payments refunded in full before their payout keep nothing,
 * so they carry neither. Credit notes issued in a later month are returns of that month in GSTR-8, so this month's
 * credit notes on earlier supplies are negative here.
 */
async function supplierDeductions(period: { start: Date; end: Date }, invoices: InvoiceSource[]) {
    const inMonth = { gte: period.start, lte: period.end };
    const isInMonth = (date: Date | null) => Boolean(date && date >= period.start && date <= period.end);
    const studioPayment = { gstOwnedBy: "STUDIO", reservation: { is: { invoiceFlow: "V2" } } } satisfies Prisma.TransactionWhereInput;
    const returnsInMonth = invoices.filter(isCustomerCreditNote);
    const returnedIds = [...new Set(returnsInMonth.flatMap(invoiceCoveredTransactionIds))];
    const [payments, returnedPayments] = await Promise.all([
        prisma.transaction.findMany({
            where: {
                status: { in: ["SUCCESS", "REFUNDED"] },
                reservation: { is: { invoiceFlow: "V2", OR: [{ startDate: inMonth }, { completedAt: inMonth }, { noShowAt: inMonth }, { cancelledAt: inMonth }] } },
            },
            select: supplierPaymentSelect,
        }),
        returnedIds.length ? prisma.transaction.findMany({ where: { id: { in: returnedIds }, ...studioPayment }, select: supplierPaymentSelect }) : [],
    ]);
    const paymentIds = payments.map((payment) => payment.id);
    const laterNotes = paymentIds.length
        ? await prisma.invoice.findMany({
              where: { ...customerCreditNoteWhere, issuedAt: { gt: period.end }, OR: [{ transactionId: { in: paymentIds } }, { transactionIds: { hasSome: paymentIds } }] },
              select: { transactionId: true, transactionIds: true, taxableValue: true, amount: true },
          })
        : [];
    const laterReturns = new Map<string, number>();
    for (const note of laterNotes) {
        const [id] = invoiceCoveredTransactionIds(note).filter((covered) => paymentIds.includes(covered));
        if (id) laterReturns.set(id, (laterReturns.get(id) ?? 0) + creditNoteTaxable(note));
    }

    const supplyOf = (payment: SupplierPayment) => {
        const found = supplierOf(payment);
        if (!found) return [];
        const kept = payment.status !== "REFUNDED" && (payment.refundedAmount ?? 0) < payment.amount;
        return [supplierSupply({ ...found.supplier, breakdown: found.breakdown, kept, laterReturns: laterReturns.get(payment.id) ?? 0 })];
    };
    const earlierSupplies = new Map(returnedPayments.flatMap((payment) => {
        const date = supplyDate(payment);
        const found = supplierOf(payment);
        return found && date && date.getTime() < period.start.getTime() ? [[payment.id, found] as const] : [];
    }));
    const returns = returnsInMonth.flatMap((note) => {
        const found = invoiceCoveredTransactionIds(note).map((id) => earlierSupplies.get(id)).find(Boolean);
        return found ? [supplierReturn(found.supplier, creditNoteTaxable(note), found.breakdown)] : [];
    });
    const supplies = payments.filter((payment) => supplierOf(payment)?.supplier.supplierGstin && isInMonth(supplyDate(payment)));
    const ended = payments.filter((payment) => isInMonth(endedAt(payment)));
    return { tcs: [...supplies.flatMap(supplyOf), ...returns], tds: ended.flatMap(supplyOf), owed: await tdsOwedByPan(ended, period.end) };
}

/** TDS each individual or HUF in the month still owes on the year's bookings up to `at`: nothing under the limit, or once payouts have covered it. */
async function tdsOwedByPan(payments: SupplierPayment[], at: Date) {
    const sellers = new Map(payments.flatMap((payment) => {
        const pan = supplierOf(payment)?.supplier.pan;
        const ownerId = payment.reservation?.listing.userId;
        return pan && ownerId && isIndividualPan(pan) ? [[pan, ownerId] as const] : [];
    }));
    const owed = await Promise.all([...sellers].map(async ([pan, ownerId]) => {
        const { gross, untaxed } = await panFyTdsPosition(prisma, pan, ownerId, { id: "", createdAt: at });
        return [pan, individualTdsOwed(gross, untaxed)] as const;
    }));
    return new Map(owed);
}

/** Every payout and self-invoice up to the month's end on the V2 payments of studios without GST that were paid or self-invoiced in it. */
async function reverseChargeEntries(period: { start: Date; end: Date }): Promise<ReverseChargeEntry[]> {
    const inMonth = { gte: period.start, lte: period.end };
    const documents = { invoiceFlow: "V2", recipientType: "OWNER", reverseCharge: true } satisfies Prisma.InvoiceWhereInput;
    const [paid, issued] = await Promise.all([
        prisma.transaction.findMany({ where: { gstOwnedBy: "ARKANET", payoutSplitAt: inMonth, reservation: { is: { invoiceFlow: "V2" } } }, select: { id: true } }),
        prisma.invoice.findMany({ where: { ...documents, issuedAt: inMonth }, select: { ownerLines: true } }),
    ]);
    const ids = [...new Set([...paid.map((payment) => payment.id), ...issued.flatMap((document) => document.ownerLines.map((line) => line.transactionId))])];
    if (ids.length === 0) return [];
    const [payments, invoiced] = await Promise.all([
        prisma.transaction.findMany({
            where: { id: { in: ids } },
            select: { id: true, metadata: true, payoutSplitAt: true, reservation: { select: { invoiceFlow: true, listing: { select: { propertyStateCode: true } } } } },
        }),
        prisma.invoice.findMany({
            where: { ...documents, issuedAt: { lte: period.end }, ownerLines: { some: { transactionId: { in: ids } } } },
            select: { documentType: true, issuedAt: true, ownerLines: true, placeOfSupplyStateCode: true },
        }),
    ]);
    return [
        ...payments.flatMap((payment) => {
            const payout = reverseChargePayoutOf(payment);
            return payout ? [{ transactionId: payment.id, stateCode: payment.reservation?.listing.propertyStateCode ?? "", kind: "payout" as const, at: payout.paidAt, amount: payout.share }] : [];
        }),
        ...invoiced.flatMap((document) => document.ownerLines.filter((line) => ids.includes(line.transactionId)).map((line) => ({
            transactionId: line.transactionId,
            stateCode: document.placeOfSupplyStateCode ?? "",
            kind: document.documentType === "CREDIT_NOTE" ? "credit" as const : "selfInvoice" as const,
            at: document.issuedAt!,
            amount: line.amount,
        }))),
    ];
}

const tableRows = <T extends Record<string, unknown>>(rows: T[], keys: Array<keyof T>) => rows.map((row) => keys.map((key) => row[key]));

/** Who files the document: ContCave for its own reverse-charge documents, else the seller. */
const issuerGstin = (document: RegisterDocument) => (document.reverseCharge ? document.party.gstin : document.seller.gstin);

const TAX_HEADERS = ["Taxable value", "IGST", "CGST", "SGST/UTGST"];
const TAX_KEYS = ["taxable", "igst", "cgst", "sgstUtgst"] as const;

/**
 * The month's document register: one row per document, V2 documents from their stored seller and tax,
 * then the GSTR-1 layout (B2B, B2C, table 11 advances, table 14 supplies through ContCave), TCS per state and TDS per
 * PAN, and the reverse charge ContCave owes on studios without GST. Credit notes waiting for a business customer's reversal count in GSTR-1 in the month it is recorded. Legacy
 * invoices with no stored tax are listed for a manual review instead of the GSTR-1 tables.
 * `sellerGstin` narrows everything to one seller.
 */
export async function financeRegisterSections(month: string, sellerGstin?: string): Promise<CsvSection[]> {
    const period = monthPeriod(month);
    const [invoices, vouchers, released] = await loadDocuments(period);
    const [advanceRows, deductions, reverseCharges, tcsGstins] = await Promise.all([advances(period, invoices), supplierDeductions(period, invoices), reverseChargeEntries(period), getTcsGstins()]);
    const forSeller = <T>(rows: T[], gstinOf: (row: T) => string) => (sellerGstin ? rows.filter((row) => gstinOf(row) === sellerGstin) : rows);
    const owners = new Map<string, Party>();

    const documents = forSeller([...invoiceDocuments(invoices, owners), ...voucherDocuments(vouchers)], issuerGstin)
        .map(registerRow)
        .sort((a, b) => a.date.localeCompare(b.date) || a.documentNumber.localeCompare(b.documentNumber));
    const gstr1 = forSeller(invoiceDocuments(taxCountsNow(invoices, released), owners), issuerGstin);
    const tcsRows = forSeller(deductions.tcs, (row) => row.supplierGstin);
    const reverseChargeRows = forSeller(reverseChargeDue(reverseCharges, period, contcaveGstinIn), (row) => row.contcaveGstin || CONTCAVE.gstin);
    const tdsRows = forSeller(deductions.tds, (row) => row.supplierGstin);

    return [
        { title: "Documents", headers: REGISTER_HEADERS.map(([, label]) => label), rows: tableRows(documents, REGISTER_HEADERS.map(([key]) => key)) },
        {
            title: "B2B invoices and credit notes (GSTR-1 tables 4 and 9B)",
            headers: ["Table", "Seller GSTIN", "Customer GSTIN", "Customer", "Document number", "Date", "Place of supply", "Rate %", ...TAX_HEADERS, "Reversal recorded on", "Customer reversed on"],
            rows: tableRows(gstr1B2b(gstr1), ["table", "sellerGstin", "customerGstin", "customer", "number", "date", "placeOfSupply", "rate", ...TAX_KEYS, "reversalRecordedOn", "customerReversedOn"]),
        },
        {
            title: "B2C supplies net of credit notes (GSTR-1 table 7)",
            headers: ["Seller GSTIN", "Place of supply", "Rate %", ...TAX_HEADERS],
            rows: tableRows(gstr1B2c(gstr1), ["sellerGstin", "placeOfSupply", "rate", ...TAX_KEYS]),
        },
        {
            title: "Legacy invoices without stored tax (review manually; not in the GSTR-1 sections)",
            headers: ["Document number", "Date", "Type", "Seller GSTIN", "Seller", "Booking", "Customer", "Customer GSTIN", "Total", "Reason"],
            rows: tableRows(gstr1ManualReview(gstr1), ["number", "date", "type", "sellerGstin", "seller", "bookingId", "customer", "customerGstin", "total", "reason"]),
        },
        {
            title: "Advances received and adjusted (GSTR-1 tables 11A and 11B)",
            headers: ["Table", "Seller GSTIN", "Place of supply", "Taxable value", "Tax"],
            rows: tableRows(forSeller(advanceRows, (row) => row.sellerGstin), ["table", "sellerGstin", "placeOfSupply", "taxable", "tax"]),
        },
        {
            title: "Supplies through ContCave as e-commerce operator (GSTR-1 table 14)",
            headers: ["ContCave TCS GSTIN", "Seller GSTIN", "Seller", ...TAX_HEADERS],
            rows: tableRows(gstr1EcoSupplies(gstr1, CONTCAVE.gstin, tcsGstins), ["ecoGstin", "sellerGstin", "seller", ...TAX_KEYS]),
        },
        {
            title: "Reverse charge to pay on studios without GST (GSTR-3B table 3.1(d))",
            headers: ["State", "ContCave GSTIN", "Taxable value", "CGST", "SGST/UTGST"],
            rows: tableRows(reverseChargeRows, ["state", "contcaveGstin", "taxable", "cgst", "sgstUtgst"]),
        },
        {
            title: "TCS per state (GSTR-8)",
            headers: ["State", "ContCave TCS GSTIN", "Supplier GSTIN", "Supplier", "Net taxable value", "TCS"],
            rows: tableRows(tcsByState(tcsRows, tcsGstins), ["state", "tcsGstin", "supplierGstin", "supplier", "taxable", "tcs"]),
        },
        {
            title: "TDS per owner PAN",
            headers: ["PAN", "Owner", "Gross amount", "Earlier bookings this year", "TDS", "TDS still to take"],
            rows: tableRows(tdsByPan(tdsRows, deductions.owed), ["pan", "owner", "gross", "catchUp", "tds", "owed"]),
        },
    ];
}
