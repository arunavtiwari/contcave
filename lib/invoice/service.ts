import {
  Invoice,
  InvoiceDocumentType,
  Prisma,
} from "@prisma/client";

import { ARKANET_VENTURES_GST, DEFAULT_SAC_CODE, GST_RATE, PLATFORM_COMMISSION_PERCENT, RENTING_SAC } from "@/constants/gst";
import { GST_STATE_NAMES_BY_CODE, gstStateLabel } from "@/constants/gstStateCodes";
import { isE2eEffectDisabled } from "@/lib/e2e-guards";
import { escapeEmailHtml } from "@/lib/email/html";
import { AttachmentInput, sendEmail } from "@/lib/email/mailer";
import { deliverableEmail } from "@/lib/email/placeholder";
import { sendCustomerPaymentInvoice } from "@/lib/email/templates";
import { UserFacingError } from "@/lib/errors";
import { roundMoney } from "@/lib/money";
import { decryptOwnerGstProfile, type OwnerGstProfile, ownerGstSelect } from "@/lib/payment-details";
import { transactionPayoutBreakdown } from "@/lib/payout/breakdown";
import { CANCELLATION_COMMISSION } from "@/lib/payout/commission";
import type { GstOwner } from "@/lib/payout/utils";
import { amountBeforeGst } from "@/lib/pricing";
import prisma from "@/lib/prismadb";
import { bookingsWithUnfinishedRefunds } from "@/lib/refund/unfinished";
import { isInvoiceEligible, settledReservationWhere } from "@/lib/reservation/status";
import { readPrivateDocument, toPrivateDocumentRef, uploadPrivateDocument } from "@/lib/storage/privateDocuments";
import { withTransientRetry } from "@/lib/transient-retry";
import { getValidatedBaseUrl } from "@/lib/utils";

import { FINANCIAL_CREDIT_NOTE_NOTE, isFinancialCreditNote, RECIPIENT_REVERSAL_NOTE, recipientReversalProblem } from "./creditNote";
import { creditNoteInvoiceInclude, creditNoteSeller, isPastCreditNoteLimit } from "./creditNoteSeller";
import { customerBilling, customerParty, v2CustomerParty } from "./customerSnapshot";
import { formatDocumentNumber } from "./documentNumber";
import { CUSTOMER_INVOICE_TYPES, invoiceableTransactionWhere, invoiceCoveredTransactionIds, paymentLineLabel } from "./documentTypes";
import { exclusiveTaxBreakup } from "./exclusiveTaxBreakup";
import { getFinancialYear, IST_TIME_ZONE } from "./financialYear";
import { isV2 } from "./flow";
import {
  assertLegacyGstin,
  assertPropertyStateCode,
  assertValidGstin,
  contcaveDocumentSeller,
  getArkanetParty,
  gstDocumentContext,
  inclusiveTaxFor,
  resolveDocumentSeller,
  supplierStatement,
} from "./gstDocument";
import { normalizeGstin } from "./gstin";
import { inclusiveTaxBreakup } from "./inclusiveTaxBreakup";
import { commissionTargets, keptFeeBy, ledgerAdjustments, type OwnerLineValue, payoutCreditDue, studioShareTargets } from "./monthlyOwnerLedger";
import {
  billOfSupplyPlaceOfSupply,
  bookingCountedWhere,
  LEGACY_MONTHLY_INVOICE_TYPES,
  legacyMonthlyDocumentFor,
  type LegacyMonthlyInvoiceType,
  monthlyBillableReservationWhere,
  type MonthlyPeriod,
  OWNER_MONTHLY_INVOICE_TYPES,
  v2BookingWhere,
} from "./monthlyOwnerScope";
import { generateInvoicePDFBlob, InvoiceLineItem, InvoiceParty, InvoicePDFData, InvoiceTaxBreakup } from "./pdfBlob";
import { reconcileLineItems } from "./reconcileLineItems";
import { contcaveGstinIn, reverseChargeContext, unregisteredSupplier } from "./reverseCharge";
import { allocateDocumentNumber, isSellerSeriesCode } from "./sellerSeries";
import { isIntraState, taxHeadFor } from "./taxHead";

const MAX_RETRY_COUNT = 5;
const DELIVERY_CLAIM_TIMEOUT_MS = 10 * 60 * 1000;
const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const BOOKING_END_INVOICE_SWEEP_DAYS = 7;
const CUSTOMER_INVOICE_LOCK_LEASE_MS = 5 * 60 * 1000;
const CUSTOMER_INVOICE_LOCK_WAIT_MS = 30_000;
const CUSTOMER_INVOICE_LOCK_POLL_MS = 250;
const MONTHLY_OWNER_PAGE_SIZE = 100;

const customerInvoiceTransactionInclude = {
  user: true,
  reservation: {
    include: {
      billingDetail: true,
      listing: { include: { user: { include: { paymentDetails: { select: ownerGstSelect } } } } },
    },
  },
} satisfies Prisma.TransactionInclude;

type CustomerInvoiceTransaction = Prisma.TransactionGetPayload<{ include: typeof customerInvoiceTransactionInclude }>;

type CustomerInvoiceBatch = { transactions: CustomerInvoiceTransaction[]; isFinal: boolean };

type CustomerInvoiceOutcome =
  | { ok: true; issued: MonthlyInvoiceResult }
  | { ok: false; error: string };

const monthlyOwnerSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  location: true,
  paymentDetails: { select: ownerGstSelect },
} satisfies Prisma.UserSelect;

type MonthlyOwner = Prisma.UserGetPayload<{ select: typeof monthlyOwnerSelect }>;

const monthlyTransactionInclude = {
  user: true,
  reservation: { include: { listing: true } },
} satisfies Prisma.TransactionInclude;

type MonthlyTransaction = Prisma.TransactionGetPayload<{ include: typeof monthlyTransactionInclude }>;

/**
 * Offline bookings record the payout as ₹0 / done on the transaction and keep the real figures in the stored payout
 * breakdown, so that breakdown is used for them.
 */
function storedBreakdown(txn: MonthlyTransaction) {
  const breakdown = (txn.metadata as { payoutBreakdown?: unknown } | null)?.payoutBreakdown as
    | { commission?: unknown; studioAmount?: unknown; payout?: unknown }
    | undefined;
  return breakdown && typeof breakdown.commission === "number" && typeof breakdown.payout === "number"
    ? {
      commission: breakdown.commission,
      studioSupply: typeof breakdown.studioAmount === "number" ? breakdown.studioAmount : breakdown.payout,
    }
    : null;
}

/** What the studio supplied to ContCave on a payment; nothing when only a cancellation fee was kept. */
const studioSupplyFor = (txn: MonthlyTransaction) => roundMoney(storedBreakdown(txn)?.studioSupply ?? (txn.payoutAmountToOwner || 0));

/**
 * The two monthly records of an owner's V2 bookings. A GST studio is billed ContCave's commission; from a studio without
 * GST, ContCave buys the studio's share and invoices itself under reverse charge.
 */
const OWNER_LEDGERS = {
  commission: { sellerType: "STUDIO", documentType: "OWNER_MONTHLY_COMMISSION_INVOICE", reverseCharge: false },
  selfInvoice: { sellerType: "ARKANET", documentType: "OWNER_MONTHLY_SELF_INVOICE", reverseCharge: true },
} as const;

type OwnerLedger = (typeof OWNER_LEDGERS)[keyof typeof OWNER_LEDGERS];

/** A ledger's invoices and the credit notes against them. */
const ownerLedgerWhere = (ledger: OwnerLedger) => ({
  invoiceFlow: "V2",
  recipientType: "OWNER",
  reverseCharge: ledger.reverseCharge,
  documentType: { in: [ledger.documentType, "CREDIT_NOTE"] },
}) satisfies Prisma.InvoiceWhereInput;

const ownerPaymentSelect = {
  id: true,
  createdAt: true,
  reservationId: true,
  bookingId: true,
  amount: true,
  refundedAmount: true,
  status: true,
  metadata: true,
  reservation: { select: { bookingId: true, sellerGstin: true, sellerLegalName: true, sellerAddress: true, listing: { select: { propertyStateCode: true, locationValue: true } } } },
} satisfies Prisma.TransactionSelect;

type OwnerPayment = Prisma.TransactionGetPayload<{ select: typeof ownerPaymentSelect }>;

/** The owner as billed for a payment's commission: the GST identity its booking recorded at the first payment. */
function commissionRecipient(payment: OwnerPayment, owner: MonthlyOwner): InvoiceParty & { gstin: string } {
  const legalName = payment.reservation?.sellerLegalName || owner.name || "Studio owner";
  return { name: legalName, legalName, address: payment.reservation?.sellerAddress || owner.location, gstin: assertValidGstin(payment.reservation?.sellerGstin, "Studio owner") };
}

/** The studio on an owner document and where it is taxed: a commission invoice in the state of the owner's GSTIN, a self-invoice in the studio's. */
type OwnerDocumentParty = { studio: InvoiceParty; placeOfSupplyStateCode: string };

const ownerPartyKey = ({ studio, placeOfSupplyStateCode }: OwnerDocumentParty) => studio.gstin ?? placeOfSupplyStateCode;

function ownerDocumentParty(ledger: OwnerLedger, payment: OwnerPayment, owner: MonthlyOwner, gstProfile: () => OwnerGstProfile | null): OwnerDocumentParty {
  if (ledger.reverseCharge) {
    const listing = payment.reservation?.listing;
    return { studio: unregisteredSupplier(owner, gstProfile(), listing?.locationValue ?? ""), placeOfSupplyStateCode: assertPropertyStateCode(listing?.propertyStateCode) };
  }
  const studio = commissionRecipient(payment, owner);
  return { studio, placeOfSupplyStateCode: studio.gstin.slice(0, 2) };
}

function coveringInvoiceWhere(transactionId: string): Prisma.InvoiceWhereInput {
  return { OR: [{ transactionId }, { transactionIds: { has: transactionId } }] };
}

function customerInvoiceKey(batch: CustomerInvoiceBatch) {
  const [first] = batch.transactions;
  return batch.isFinal ? finalInvoiceKey(first.reservationId!) : `customer:payment:${first.id}`;
}

/** What a payment still bills after refunds made before the invoice (each on its refund voucher). */
const invoicedAmount = (txn: { amount: number; refundedAmount: number | null }) => roundMoney(txn.amount - (txn.refundedAmount ?? 0));

const finalInvoiceKey = (reservationId: string) => `customer:final:${reservationId}`;

function recordedGstOwner(transactions: CustomerInvoiceTransaction[]): GstOwner {
  const owners = new Set(transactions.map((txn) => txn.gstOwnedBy));
  if (owners.size !== 1) {
    throw new Error(`Payments ${transactions.map((txn) => txn.id).join(", ")} were recorded under different GST status`);
  }
  const [owner] = owners;
  if (owner !== "STUDIO" && owner !== "ARKANET") throw new Error(`Payment ${transactions[0].id} has no recorded GST status`);
  return owner;
}

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

async function acquireCustomerInvoiceLock(reservationId: string) {
  const idempotencyKey = `customer:${reservationId}`;
  const deadline = Date.now() + CUSTOMER_INVOICE_LOCK_WAIT_MS;
  for (;;) {
    await prisma.invoiceIdempotencyLock.deleteMany({
      where: { idempotencyKey, createdAt: { lt: new Date(Date.now() - CUSTOMER_INVOICE_LOCK_LEASE_MS) } },
    });
    try {
      return await prisma.invoiceIdempotencyLock.create({ data: { idempotencyKey } });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
    if (Date.now() >= deadline) throw new Error("Customer invoicing is already in progress for this booking");
    await new Promise((resolve) => setTimeout(resolve, CUSTOMER_INVOICE_LOCK_POLL_MS));
  }
}

async function withCustomerInvoiceLock<T>(reservationId: string, task: () => Promise<T>): Promise<T> {
  const lock = await acquireCustomerInvoiceLock(reservationId);
  try {
    return await task();
  } finally {
    await prisma.invoiceIdempotencyLock.deleteMany({ where: { id: lock.id } });
  }
}

function memoize<T>(load: () => T): () => T {
  let loaded: { value: T } | undefined;
  return () => (loaded ??= { value: load() }).value;
}

async function loadInvoiceTransactions(ids: string[]) {
  const transactions = await prisma.transaction.findMany({
    where: { id: { in: ids } },
    include: customerInvoiceTransactionInclude,
    orderBy: { createdAt: "asc" },
  });
  if (transactions.length !== ids.length) throw new Error("Transaction not found");
  return transactions;
}

function assertInvoiceable(transactions: CustomerInvoiceTransaction[]) {
  for (const txn of transactions) {
    if (!txn.reservation) throw new Error("Reservation not found");
    if (txn.status !== "SUCCESS") throw new Error("Cannot invoice an unsuccessful transaction");
    if (!isInvoiceEligible(txn.reservation)) throw new Error("Customer tax invoices are issued once the booking has ended");
  }
}

type TxClient = Prisma.TransactionClient;

type MonthlyInvoiceResult = {
  invoice: Invoice;
  attachment?: AttachmentInput;
};

type MonthPeriod = {
  start: Date;
  end: Date;
  key: string;
};

const e2eAttachmentCache = new Map<string, AttachmentInput>();

function calculateTaxBreakup(taxableValue: number, supplierGstin: string, posStateCode: string): InvoiceTaxBreakup {
  return exclusiveTaxBreakup(taxableValue, assertValidGstin(supplierGstin, "Supplier").slice(0, 2) === posStateCode);
}

function zeroTaxBreakup(taxableValue: number): InvoiceTaxBreakup {
  return {
    taxableValue: roundMoney(taxableValue),
    cgstRate: 0,
    cgstAmount: 0,
    sgstRate: 0,
    sgstAmount: 0,
    igstRate: 0,
    igstAmount: 0,
    totalTax: 0,
  };
}

function applyTaxToLineItem(item: InvoiceLineItem, tax: InvoiceTaxBreakup): InvoiceLineItem {
  return {
    ...item,
    cgstRate: tax.cgstRate,
    cgstAmount: tax.cgstAmount,
    sgstRate: tax.sgstRate,
    sgstAmount: tax.sgstAmount,
    igstRate: tax.igstRate,
    igstAmount: tax.igstAmount,
  };
}

function applyTaxRatesToLineItem(item: InvoiceLineItem, tax: InvoiceTaxBreakup): InvoiceLineItem {
  return {
    ...item,
    cgstRate: tax.cgstRate,
    cgstAmount: roundMoney(item.taxableValue * tax.cgstRate),
    sgstRate: tax.sgstRate,
    sgstAmount: roundMoney(item.taxableValue * tax.sgstRate),
    igstRate: tax.igstRate,
    igstAmount: roundMoney(item.taxableValue * tax.igstRate),
  };
}

function assertObjectId(value: string, fieldName: string) {
  const normalized = value.trim();
  if (!OBJECT_ID_PATTERN.test(normalized)) throw new Error(`${fieldName} must be a valid id`);
  return normalized;
}

function formatInr(value: number) {
  return `Rs. ${roundMoney(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateIST(value: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: IST_TIME_ZONE,
  }).format(value);
}

function getMonthKey(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
  }).format(date);
}

export function getPreviousMonthPeriod(reference = new Date()): MonthPeriod {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(reference);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const startUtc = new Date(Date.UTC(year, month - 2, 1, -5, -30, 0, 0));
  const endUtc = new Date(Date.UTC(year, month - 1, 1, -5, -30, -1, 999));
  return { start: startUtc, end: endUtc, key: getMonthKey(startUtc) };
}

export function getCurrentMonthToDatePeriod(reference = new Date()): MonthPeriod {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(reference);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const startUtc = new Date(Date.UTC(year, month - 1, 1, -5, -30, 0, 0));
  return { start: startUtc, end: reference, key: getMonthKey(reference) };
}

function getSeries(documentType: InvoiceDocumentType, ownerSeriesCode?: string) {
  if (documentType === "OWNER_MONTHLY_COMMISSION_INVOICE") return "CCM";
  if (documentType === "CUSTOMER_STUDIO_TAX_INVOICE" || documentType === "OWNER_MONTHLY_BILL_OF_SUPPLY") {
    if (!ownerSeriesCode) throw new Error("Owner invoice series requires the owner's series code");
    return `${OWNER_SERIES_PREFIX[documentType]}${ownerSeriesCode}`;
  }
  return "CC";
}

const OWNER_SERIES_PREFIX = { CUSTOMER_STUDIO_TAX_INVOICE: "ST", OWNER_MONTHLY_BILL_OF_SUPPLY: "BOS" } as const;
const SERIES_CODE_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const SERIES_CODE_ATTEMPTS = 20;

function randomSeriesCode() {
  return Array.from({ length: 4 }, () => SERIES_CODE_ALPHABET[Math.floor(Math.random() * SERIES_CODE_ALPHABET.length)]).join("");
}

async function seriesCodeOwners(code: string) {
  const invoices = await prisma.invoice.findMany({
    where: { OR: Object.values(OWNER_SERIES_PREFIX).map((prefix) => ({ invoiceNumber: { startsWith: `${prefix}${code}-` } })) },
    select: { userId: true, documentType: true, reservation: { select: { listing: { select: { userId: true } } } } },
  });
  return new Set(invoices.map((invoice) =>
    invoice.documentType === "CUSTOMER_STUDIO_TAX_INVOICE" ? invoice.reservation?.listing.userId : invoice.userId
  ));
}

async function seriesCodeUsedByAnotherOwner(code: string, ownerId: string) {
  if (await isSellerSeriesCode(code)) return true;
  const owners = await seriesCodeOwners(code);
  return !owners.has(ownerId) && owners.size > 0;
}

async function ownerSeriesCode(ownerId: string): Promise<string> {
  const existing = await prisma.invoiceSeriesCode.findUnique({ where: { ownerId } });
  if (existing) return existing.code;

  const candidates = [ownerId.slice(-4).toUpperCase(), ...Array.from({ length: SERIES_CODE_ATTEMPTS }, randomSeriesCode)];
  for (const code of candidates) {
    if (await seriesCodeUsedByAnotherOwner(code, ownerId)) continue;
    try {
      return (await prisma.invoiceSeriesCode.create({ data: { ownerId, code } })).code;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const claimed = await prisma.invoiceSeriesCode.findUnique({ where: { ownerId } });
      if (claimed) return claimed.code;
    }
  }
  throw new Error("Could not allocate a unique invoice series for this owner");
}

async function allocateInvoiceNumber(tx: TxClient, params: {
  documentType: InvoiceDocumentType;
  financialYear: string;
  ownerId?: string | null;
  ownerSeriesCode?: string;
}) {
  const series = getSeries(params.documentType, params.ownerSeriesCode);
  const scopeKey = [
    params.financialYear,
    series,
    params.ownerId || "GLOBAL",
  ].join(":");

  const sequenceRecord = await tx.invoiceSequence.upsert({
    where: { scopeKey },
    create: {
      scopeKey,
      financialYear: params.financialYear,
      series,
      ownerId: params.ownerId || null,
      nextNumber: 2,
    },
    update: {
      nextNumber: { increment: 1 },
    },
  });

  const sequence = sequenceRecord.nextNumber - 1;

  return {
    sequence,
    documentNumber: formatDocumentNumber(series, params.financialYear, sequence),
  };
}

async function createInvoiceWithIdempotency(params: {
  idempotencyKey: string;
  create: (tx: TxClient) => Promise<Invoice>;
}) {
  const existing = await prisma.invoice.findFirst({
    where: { idempotencyKey: params.idempotencyKey },
  });
  if (existing) return existing;

  return withTransientRetry(async (attempt) => {
    if (attempt > 1) {
      const retryExisting = await prisma.invoice.findFirst({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (retryExisting) return retryExisting;
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const already = await tx.invoice.findFirst({
          where: { idempotencyKey: params.idempotencyKey },
        });
        if (already) return already;

        await tx.invoiceIdempotencyLock.create({
          data: { idempotencyKey: params.idempotencyKey },
        });

        return await params.create(tx);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        const lockedInvoice = await prisma.invoice.findFirst({
          where: { idempotencyKey: params.idempotencyKey },
        });
        if (lockedInvoice) return lockedInvoice;
      }
      throw error;
    }
  });
}

function actualLocationLabel(value: Prisma.JsonValue | null | undefined) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const obj = value as Record<string, unknown>;
  return String(obj.display_name || obj.label || obj.value || "").trim();
}

function placeOfSupply(value: Prisma.JsonValue | null | undefined, fallback: string | null | undefined, stateCode?: string | null) {
  const codeLabel = stateCode && GST_STATE_NAMES_BY_CODE[stateCode]
    ? `${GST_STATE_NAMES_BY_CODE[stateCode]} (${stateCode})`
    : null;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    const city = String(obj.value || obj.label || "").trim();
    const state = String(obj.state || obj.region || "").trim();
    if (city && codeLabel) return `${city}, ${codeLabel}`;
    if (state && stateCode) return `${state} (${stateCode})`;
    if (state) return state;
  }
  if (fallback && codeLabel) return `${fallback}, ${codeLabel}`;
  return codeLabel || fallback || "India";
}

function getBillingPeriodLabel(start: Date, end: Date) {
  return `${formatDateIST(start)} - ${formatDateIST(end)}`;
}

function buildInvoiceAttachment(invoice: Invoice, pdfBuffer: Buffer): AttachmentInput {
  return {
    filename: `${invoice.invoiceNumber}.pdf`,
    content: pdfBuffer.toString("base64"),
  };
}

async function downloadInvoiceAttachment(invoice: Invoice): Promise<AttachmentInput | undefined> {
  if (!invoice.invoiceUrl) return undefined;
  if (isE2eEffectDisabled("E2E_DISABLE_R2_UPLOAD")) return e2eAttachmentCache.get(invoice.id);
  try {
    const buffer = await readPrivateDocument(invoice.invoiceUrl, 10_000_000);
    return {
      filename: `${invoice.invoiceNumber}.pdf`,
      content: buffer.toString("base64"),
    };
  } catch (error) {
    console.error("[InvoiceService] Invoice attachment download error", error);
    return undefined;
  }
}

async function uploadInvoicePdf(params: {
  invoice: Invoice;
  pdfBuffer: Buffer;
}) {
  const key = [
    "users",
    params.invoice.userId,
    "billing",
    "invoices",
    params.invoice.financialYear || "legacy",
    params.invoice.documentType,
    params.invoice.id,
    `${params.invoice.invoiceNumber}.pdf`,
  ].join("/");

  if (isE2eEffectDisabled("E2E_DISABLE_R2_UPLOAD")) return toPrivateDocumentRef(key);
  return uploadPrivateDocument({ key, body: params.pdfBuffer, contentType: "application/pdf" });
}

function getInvoiceEmailSubject(invoice: Invoice) {
  if (invoice.documentType === "OWNER_MONTHLY_COMMISSION_INVOICE") {
    return `ContCave monthly commission invoice ${invoice.invoiceNumber}`;
  }
  if (invoice.documentType === "OWNER_MONTHLY_BILL_OF_SUPPLY") {
    return `Studio bill of supply ${invoice.invoiceNumber}`;
  }
  if (invoice.documentType === "OWNER_MONTHLY_SELF_INVOICE") return `ContCave monthly self-invoice ${invoice.invoiceNumber}`;
  if (invoice.documentType === "CREDIT_NOTE") return `Your ContCave credit note ${invoice.invoiceNumber}`;
  return `Your ContCave invoice ${invoice.invoiceNumber}`;
}

const EMAIL_DOCUMENT_LABELS: Partial<Record<InvoiceDocumentType, string>> = {
  OWNER_MONTHLY_COMMISSION_INVOICE: "monthly commission invoice",
  OWNER_MONTHLY_BILL_OF_SUPPLY: "bill of supply",
  OWNER_MONTHLY_SELF_INVOICE: "monthly self-invoice",
  SUPPLEMENTARY_INVOICE: "supplementary invoice",
  CREDIT_NOTE: "credit note",
};

function getInvoiceEmailHtml(invoice: Invoice, recipientName?: string | null) {
  const documentLabel = EMAIL_DOCUMENT_LABELS[invoice.documentType] ?? "tax invoice";
  const invoiceUrl = invoice.invoiceUrl
    ? `<p><a href="${escapeEmailHtml(`${getValidatedBaseUrl()}/api/documents/invoices/${invoice.id}`)}" style="color:#111827;font-weight:600;">View invoice PDF</a></p>`
    : "";
  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8" /><title>${invoice.invoiceNumber}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#374151;">
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table width="100%" style="max-width:560px;background:#ffffff;border-radius:8px;padding:32px;">
          <tr>
            <td style="font-size:15px;line-height:1.6;">
              <div style="margin-bottom:24px;text-align:left;">
                <img src="${getValidatedBaseUrl()}/assets/logo.png" alt="ContCave" style="height:36px;width:auto;display:block;" />
              </div>
               <p>Hi ${escapeEmailHtml(recipientName || "there")},</p>
               <p>Your ContCave ${documentLabel} <strong>${invoice.invoiceNumber}</strong> is attached for your records.</p>
              <p><strong>Total:</strong> ${formatInr(invoice.totalAmount)}</p>
              ${invoiceUrl}
              <hr style="border:none;border-top:1px solid #e5e7eb;margin:32px 0;" />
              <p style="font-size:13px;color:#9ca3af;line-height:1.6;margin:0;">ContCave by Arkanet Ventures LLP.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function assertNoForbiddenInvoiceText(data: InvoicePDFData) {
  const text = JSON.stringify(data);
  if (/\b(TDS|194C|194H|Form 16A)\b/i.test(text)) {
    throw new Error("Generated invoice data contains forbidden TDS references");
  }
}

async function auditInvoice(invoice: Invoice, action: string, metadata: Prisma.InputJsonObject = {}) {
  await prisma.auditLog.create({
    data: {
      userId: invoice.userId,
      action,
      resource: "Invoice",
      resourceId: invoice.id,
      metadata,
    },
  }).catch((error) => {
    console.error("[InvoiceService] Audit log failed", error);
  });
}

/** The figures an invoice was issued with, so printing it again after a refund or a price change shows the same document. */
function asIssued(pdfData: InvoicePDFData, invoice: Invoice): InvoicePDFData {
  const { taxBreakup } = (invoice.totals ?? {}) as { taxBreakup?: InvoiceTaxBreakup };
  return {
    ...pdfData,
    documentType: invoice.documentType,
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate: invoice.issuedAt ?? invoice.createdAt,
    amount: invoice.amount,
    gstAmount: invoice.gstAmount ?? pdfData.gstAmount,
    totalAmount: invoice.totalAmount,
    lineItems: (invoice.lineItems as unknown as InvoiceLineItem[] | null) ?? pdfData.lineItems,
    taxBreakup: taxBreakup ?? pdfData.taxBreakup,
  };
}

async function renderAndStore(invoice: Invoice, pdfData: InvoicePDFData): Promise<{ invoice: Invoice; attachment: AttachmentInput }> {
  assertNoForbiddenInvoiceText(pdfData);
  const pdfBlob = await generateInvoicePDFBlob(pdfData);
  const pdfBuffer = Buffer.from(await pdfBlob.arrayBuffer());

  try {
    const invoiceUrl = await uploadInvoicePdf({ invoice, pdfBuffer });
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        invoiceUrl,
        generatedAt: invoice.generatedAt || new Date(),
        storedAt: new Date(),
      },
    });
    await prisma.invoice.updateMany({
      where: {
        id: invoice.id,
        OR: [{ emailSentAt: null }, { emailSentAt: { isSet: false } }],
      },
      data: { status: invoice.emailSkipped ? "STORED" : "EMAIL_PENDING" },
    });
    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    await auditInvoice(stored, "INVOICE_STORED", { invoiceNumber: stored.invoiceNumber });
    const attachment = buildInvoiceAttachment(stored, pdfBuffer);
    if (isE2eEffectDisabled("E2E_DISABLE_R2_UPLOAD")) e2eAttachmentCache.set(stored.id, attachment);
    return { invoice: stored, attachment };
  } catch (error) {
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        status: "EMAIL_FAILED",
        emailError: error instanceof Error ? error.message : "Invoice PDF storage failed",
      },
    });
    throw error;
  }
}

const COMMISSION_INVOICE_NOTES = [
  `Platform commission on bookings invoiced to customers in the billing period, including cancellation fees and no-shows, adjusted for credit notes: ${PLATFORM_COMMISSION_PERCENT}% of the booking value, or ${CANCELLATION_COMMISSION.pct * 100}% for partial cancellations and no-shows, plus GST at ${GST_RATE * 100}%.`,
  "The commission was deducted from your payouts, so nothing is payable on this invoice.",
  "Computer-generated invoice.",
];

const selfInvoiceNotes = (document: Invoice) => [
  "Issued by Arkanet Ventures LLP for your share of bookings invoiced to customers in the billing period, because you are not registered for GST.",
  `GST of ${formatInr(document.gstAmount ?? 0)} is payable by Arkanet Ventures LLP under reverse charge. It is not deducted from your payouts.`,
  "Computer-generated invoice.",
];

function ownerCreditNoteNotes(document: Invoice, linked: Invoice) {
  if (document.financialCreditNote) return [FINANCIAL_CREDIT_NOTE_NOTE];
  if (document.reverseCharge) {
    return [`This credit note reduces self-invoice ${linked.invoiceNumber} by ${formatInr(document.totalAmount)}, and the GST Arkanet Ventures LLP pays on it under reverse charge by ${formatInr(document.gstAmount ?? 0)}, after customer refunds on these bookings.`];
  }
  return [
    `This credit note reduces the commission on commission invoice ${linked.invoiceNumber} by ${formatInr(document.totalAmount)}, including GST of ${formatInr(document.gstAmount ?? 0)}, after customer refunds or credit notes on these bookings.`,
    ...(document.pendingRecipientReversal ? [RECIPIENT_REVERSAL_NOTE] : []),
  ];
}

/**
 * A refund counts on the invoice only once it is final and has its refund voucher: until then the invoice waits (the
 * sweep issues it), so a refund is never both left out of the invoice and credited against it.
 */
const hasUnfinishedRefunds = async (reservationId: string) => (await bookingsWithUnfinishedRefunds({ reservationId })).length > 0;

export class InvoiceService {
  static async ensureCustomerInvoiceForTransaction(transactionIdInput: string): Promise<MonthlyInvoiceResult> {
    const transactionId = assertObjectId(transactionIdInput, "transactionId");
    const existing = await this.findCustomerInvoiceCovering(transactionId);
    if (existing?.invoiceUrl && existing.storedAt) {
      return { invoice: existing, attachment: await downloadInvoiceAttachment(existing) };
    }
    if (existing) {
      const batch = { transactions: await loadInvoiceTransactions(invoiceCoveredTransactionIds(existing)), isFinal: existing.transactionIds.length > 0 };
      return await this.issueCustomerInvoice(batch, existing.idempotencyKey || customerInvoiceKey(batch));
    }

    const transactions = await loadInvoiceTransactions([transactionId]);
    assertInvoiceable(transactions);
    const outcomes = await this.issueUncoveredCustomerInvoices(transactions[0].reservationId!);
    const issued = outcomes.find((outcome) => outcome.ok && invoiceCoveredTransactionIds(outcome.issued.invoice).includes(transactionId));
    if (issued?.ok) return issued.issued;
    const covering = await this.findCustomerInvoiceCovering(transactionId);
    if (covering) return await this.ensureCustomerInvoiceForTransaction(transactionId);
    throw new Error(outcomes.find((outcome) => !outcome.ok)?.error ?? "The customer invoice waits for this booking's refund to finish");
  }

  static async findCustomerInvoiceCovering(transactionId: string) {
    return await prisma.invoice.findFirst({
      where: { documentType: { in: CUSTOMER_INVOICE_TYPES }, ...coveringInvoiceWhere(transactionId) },
      orderBy: { createdAt: "desc" },
    });
  }

  private static async issueUncoveredCustomerInvoices(reservationId: string): Promise<CustomerInvoiceOutcome[]> {
    return await withCustomerInvoiceLock(reservationId, async () => {
      const [transactions, invoices] = await Promise.all([
        prisma.transaction.findMany({
          where: { reservationId, ...invoiceableTransactionWhere },
          include: customerInvoiceTransactionInclude,
          orderBy: { createdAt: "asc" },
        }),
        prisma.invoice.findMany({
          where: { reservationId, documentType: { in: CUSTOMER_INVOICE_TYPES } },
          select: { transactionId: true, transactionIds: true },
        }),
      ]);
      const covered = new Set(invoices.flatMap(invoiceCoveredTransactionIds));
      const uncovered = transactions.filter((txn) => !covered.has(txn.id));
      if (uncovered.length === 0 || await hasUnfinishedRefunds(reservationId)) return [];

      const batches: CustomerInvoiceBatch[] = covered.size === 0
        ? [{ transactions: uncovered, isFinal: true }]
        : uncovered.map((txn) => ({ transactions: [txn], isFinal: false }));
      const outcomes: CustomerInvoiceOutcome[] = [];
      for (const batch of batches) {
        try {
          assertInvoiceable(batch.transactions);
          outcomes.push({ ok: true, issued: await this.issueCustomerInvoice(batch, customerInvoiceKey(batch)) });
        } catch (error) {
          console.error("[InvoiceService] Customer invoice failed", { reservationId, error });
          outcomes.push({ ok: false, error: error instanceof Error ? error.message : String(error) });
        }
      }
      return outcomes;
    });
  }

  private static async issueCustomerInvoice(batch: CustomerInvoiceBatch, idempotencyKey: string): Promise<MonthlyInvoiceResult> {
    const { transactions, isFinal } = batch;
    const existing = await prisma.invoice.findFirst({ where: { idempotencyKey } });
    const [first] = transactions;
    if (!first.reservation) throw new Error("Reservation not found");
    const reservation = first.reservation;
    const listing = reservation.listing;
    const owner = listing.user;
    const billing = customerBilling(reservation);

    const location = actualLocationLabel(listing.actualLocation);
    const v2Seller = isV2(reservation) ? await resolveDocumentSeller(reservation, owner, location || listing.locationValue) : null;
    const studioHasGst = (v2Seller ? v2Seller.type : recordedGstOwner(transactions)) === "STUDIO";
    const propertyStateCode = assertPropertyStateCode(existing?.placeOfSupplyStateCode ?? listing.propertyStateCode);
    const supplementary = Boolean(v2Seller) && !isFinal;
    const documentType: InvoiceDocumentType = supplementary
      ? "SUPPLEMENTARY_INVOICE"
      : studioHasGst ? "CUSTOMER_STUDIO_TAX_INVOICE" : "CUSTOMER_ARKANET_TAX_INVOICE";
    const issuedAt = existing?.issuedAt ?? new Date();
    const cancellationCharge = Boolean(isFinal && reservation.cancelledAt && reservation.cancelledAt <= issuedAt);
    const financialYear = getFinancialYear(issuedAt);
    const totalAmount = roundMoney(
      transactions.length === 1 ? invoicedAmount(first) || reservation.totalPrice : transactions.reduce((sum, txn) => sum + invoicedAmount(txn), 0)
    );
    const gst = v2Seller ? gstDocumentContext(v2Seller, propertyStateCode) : null;

    const legacyStudioSeller = studioHasGst && !v2Seller;
    const studioPayment = legacyStudioSeller ? decryptOwnerGstProfile(owner.paymentDetails) : null;
    const studioGstin = legacyStudioSeller ? assertLegacyGstin(studioPayment?.gstin, "Studio") : null;
    const supplierGstin = v2Seller?.gstin || studioGstin || assertValidGstin(ARKANET_VENTURES_GST.gstin, "ContCave");
    const intraState = gst ? isIntraState(gst.taxHead) : supplierGstin.slice(0, 2) === propertyStateCode;
    const taxBreakup = inclusiveTaxBreakup(totalAmount, intraState);
    const amount = taxBreakup.taxableValue;
    const gstAmount = taxBreakup.totalTax;
    const sac = gst ? RENTING_SAC : { code: DEFAULT_SAC_CODE };

    const billedBy: InvoiceParty = v2Seller?.party ?? (legacyStudioSeller
      ? {
        name: studioPayment?.companyName || owner.name || "Studio Partner",
        legalName: studioPayment?.companyName || owner.name || "Studio Partner",
        address: studioPayment?.companyAddress || location || listing.locationValue,
        phone: owner.phone,
        email: owner.email,
        gstin: studioGstin,
        label: "Generated via ContCave",
      }
      : getArkanetParty());

    const lineItemFor = (txn: CustomerInvoiceTransaction, taxable: number): InvoiceLineItem => ({
      description: cancellationCharge ? `Cancellation charge: ${paymentLineLabel(txn).toLowerCase()}` : paymentLineLabel(txn),
      subText: `${listing.title} processed via ContCave`,
      sac: sac.code,
      quantity: "1",
      rate: taxable,
      taxableValue: taxable,
    });
    const lineItems = transactions.length === 1
      ? [applyTaxToLineItem(lineItemFor(first, amount), taxBreakup)]
      : reconcileLineItems(transactions.map((txn) => {
        const lineTax = inclusiveTaxBreakup(invoicedAmount(txn), intraState);
        return applyTaxToLineItem(lineItemFor(txn, lineTax.taxableValue), lineTax);
      }), taxBreakup);

    const vouchers = isFinal
      ? await prisma.paymentVoucher.findMany({
        where: { transactionId: { in: transactions.map((txn) => txn.id) }, voucherType: { in: ["RECEIPT_VOUCHER", "REFUND_VOUCHER"] } },
        select: { voucherNumber: true, voucherType: true },
        orderBy: { createdAt: "asc" },
      })
      : [];
    const numbers = (type: "RECEIPT_VOUCHER" | "REFUND_VOUCHER") => vouchers.filter((voucher) => voucher.voucherType === type).map((voucher) => voucher.voucherNumber);
    const [receipts, refunds] = [numbers("RECEIPT_VOUCHER"), numbers("REFUND_VOUCHER")];
    const refundNote = refunds.length > 0 ? `, less the refund under refund voucher${refunds.length > 1 ? "s" : ""} ${refunds.join(", ")}` : "";
    const advanceNote = receipts.length > 0
      ? [`Adjusted against the advance received under receipt voucher${receipts.length > 1 ? "s" : ""} ${receipts.join(", ")}${refundNote}. Balance payable: nil.`]
      : [];
    const finalInvoice = supplementary
      ? await prisma.invoice.findFirst({ where: { idempotencyKey: finalInvoiceKey(reservation.id) }, select: { invoiceNumber: true } })
      : null;

    const billedTo = v2Seller ? v2CustomerParty(reservation, first.user) : customerParty(billing, first.user);

    const pdfData: InvoicePDFData = {
      documentType,
      invoiceNumber: "",
      invoiceDate: issuedAt,
      placeOfSupply: gst ? null : placeOfSupply(listing.actualLocation, listing.locationValue, propertyStateCode),
      gst: gst?.pdf,
      sac,
      paymentMode: "Collected via ContCave",
      bookingId: reservation.bookingId,
      studioName: listing.title,
      bookingDate: reservation.startDate,
      durationLabel: `${reservation.startTime} - ${reservation.endTime}`,
      billedBy,
      billedTo,
      lineItems,
      amount,
      gstAmount,
      taxBreakup,
      totalAmount,
      referenceLine: finalInvoice ? `Supplementary to tax invoice ${finalInvoice.invoiceNumber}` : null,
      notes: [
        ...(cancellationCharge ? ["Cancellation charge kept under the booking's cancellation policy, at the same rate and place of supply as the booking."] : []),
        ...advanceNote,
        ...(v2Seller?.type === "STUDIO"
          ? supplierStatement(v2Seller)
          : studioHasGst
          ? [
            `This invoice is issued by ${billedBy.legalName || billedBy.name}, generated through the ContCave platform on the studio's behalf.`,
            "Place of supply is based on the studio location for services related to immovable property.",
            "Input tax credit is subject to applicable GST law and recipient eligibility.",
            "Payment is collected by ContCave and settled to the studio as per platform terms.",
          ]
          : [
            "This is a computer-generated invoice and does not require a physical signature.",
            "Place of supply is based on the studio location for services related to immovable property.",
            "Input tax credit is subject to applicable GST law and recipient eligibility.",
            "Subject to Delhi jurisdiction.",
          ]),
      ],
    };

    const seriesCode = legacyStudioSeller ? await ownerSeriesCode(owner.id) : undefined;
    const invoice = await createInvoiceWithIdempotency({
      idempotencyKey,
      create: async (tx) => {
      const allocated = v2Seller
        ? await allocateDocumentNumber(tx, { kind: supplementary ? "SUPPLEMENTARY_INVOICE" : "TAX_INVOICE", seller: v2Seller, financialYear })
        : await allocateInvoiceNumber(tx, {
          documentType,
          financialYear,
          ownerId: studioHasGst ? owner.id : null,
          ownerSeriesCode: seriesCode,
        });

      return await tx.invoice.create({
        data: {
          ...gst?.stored,
          invoiceNumber: allocated.documentNumber,
          userId: first.userId,
          reservationId: reservation.id,
          transactionId: first.id,
          transactionIds: isFinal ? transactions.map((txn) => txn.id) : [],
          billingId: billing?.id || null,
          amount,
          gstAmount,
          totalAmount,
          taxableValue: taxBreakup.taxableValue,
          cgstRate: taxBreakup.cgstRate,
          cgstAmount: taxBreakup.cgstAmount,
          sgstRate: taxBreakup.sgstRate,
          sgstAmount: taxBreakup.sgstAmount,
          igstRate: taxBreakup.igstRate,
          igstAmount: taxBreakup.igstAmount,
          invoiceUrl: "",
          documentType,
          issuerType: studioHasGst ? "STUDIO" : "ARKANET",
          recipientType: "CUSTOMER",
          financialYear,
          issuedAt,
          generatedAt: new Date(),
          sequence: allocated.sequence,
          idempotencyKey,
          status: "GENERATED",
          lineItems: pdfData.lineItems as unknown as Prisma.InputJsonValue,
          totals: { amount, gstAmount, totalAmount, taxBreakup } as unknown as Prisma.InputJsonObject,
        },
      });
      },
    });

    if (!existing) await auditInvoice(invoice, "INVOICE_GENERATED", { invoiceNumber: invoice.invoiceNumber, documentType });
    return await renderAndStore(invoice, asIssued(pdfData, invoice));
  }

  /**
   * Money returned after an invoice is a credit note against that invoice, in the same seller's name,
   * place of supply and tax split; all credit notes together never exceed the invoice. One credit note per invoice per refund.
   */
  static async issueCreditNote(params: { invoiceId: string; transactionId: string; amount: number; reason: string; refundKey: string; emailSkipped?: boolean }): Promise<Invoice> {
    const invoice = await prisma.invoice.findUnique({ where: { id: assertObjectId(params.invoiceId, "invoiceId") }, include: creditNoteInvoiceInclude });
    if (!invoice?.reservation || !CUSTOMER_INVOICE_TYPES.includes(invoice.documentType)) {
      throw new Error("Credit notes are issued only against a booking's customer invoices");
    }
    const idempotencyKey = `credit-note:${invoice.id}:${params.refundKey}`;
    const existing = await prisma.invoice.findFirst({ where: { idempotencyKey } });
    if (existing?.invoiceUrl && existing.storedAt) return existing;

    const amount = roundMoney(params.amount);
    const credited = await prisma.invoice.aggregate({
      where: { linkedInvoiceId: invoice.id, documentType: "CREDIT_NOTE", NOT: { idempotencyKey } },
      _sum: { totalAmount: true },
    });
    if (roundMoney((credited._sum.totalAmount ?? 0) + amount) > invoice.totalAmount) {
      throw new UserFacingError(`Credit notes against ${invoice.invoiceNumber} can't exceed its ${formatInr(invoice.totalAmount)}`);
    }

    const { reservation } = invoice;
    const seller = await creditNoteSeller(invoice);
    const placeOfSupplyStateCode = invoice.placeOfSupplyStateCode ?? assertPropertyStateCode(reservation.listing.propertyStateCode);
    const gst = gstDocumentContext(seller, placeOfSupplyStateCode);
    const issuedAt = new Date();
    const financial = await isPastCreditNoteLimit(invoice, seller, issuedAt);
    const tax = financial ? zeroTaxBreakup(amount) : inclusiveTaxFor(amount, gst.taxHead);
    const financialYear = getFinancialYear(issuedAt);
    const lineItems = [applyTaxToLineItem({
      description: `Credit against tax invoice ${invoice.invoiceNumber}`,
      subText: params.reason,
      sac: RENTING_SAC.code,
      quantity: "1",
      rate: tax.taxableValue,
      taxableValue: tax.taxableValue,
    }, tax)];

    const creditNote = await createInvoiceWithIdempotency({
      idempotencyKey,
      create: async (tx) => {
        const allocated = await allocateDocumentNumber(tx, { kind: "CREDIT_NOTE", seller, financialYear });
        return await tx.invoice.create({
          data: {
            ...gst.stored,
            invoiceNumber: allocated.documentNumber,
            userId: invoice.userId,
            reservationId: reservation.id,
            transactionId: params.transactionId,
            transactionIds: [],
            billingId: invoice.billingId,
            amount: tax.taxableValue,
            gstAmount: tax.totalTax,
            totalAmount: amount,
            taxableValue: tax.taxableValue,
            cgstRate: tax.cgstRate,
            cgstAmount: tax.cgstAmount,
            sgstRate: tax.sgstRate,
            sgstAmount: tax.sgstAmount,
            igstRate: tax.igstRate,
            igstAmount: tax.igstAmount,
            invoiceUrl: "",
            documentType: "CREDIT_NOTE",
            issuerType: invoice.issuerType,
            recipientType: "CUSTOMER",
            financialYear,
            issuedAt,
            generatedAt: issuedAt,
            sequence: allocated.sequence,
            idempotencyKey,
            status: "GENERATED",
            lineItems: lineItems as unknown as Prisma.InputJsonValue,
            totals: { amount: tax.taxableValue, gstAmount: tax.totalTax, totalAmount: amount, taxBreakup: tax } as unknown as Prisma.InputJsonObject,
            linkedInvoiceId: invoice.id,
            financialCreditNote: financial,
            emailSkipped: params.emailSkipped ?? false,
            pendingRecipientReversal: !financial && Boolean(customerBilling(reservation)),
          },
        });
      },
    });
    await auditInvoice(creditNote, "INVOICE_GENERATED", { invoiceNumber: creditNote.invoiceNumber, documentType: "CREDIT_NOTE", linkedInvoice: invoice.invoiceNumber, reason: params.reason });
    return await this.renderCreditNote(creditNote.id);
  }

  /** Renders a credit note from its stored row, so a failed upload can be retried with exactly the issued figures. */
  private static async renderCreditNote(creditNoteId: string): Promise<Invoice> {
    const creditNote = await prisma.invoice.findUniqueOrThrow({ where: { id: creditNoteId }, include: creditNoteInvoiceInclude });
    const linked = creditNote.linkedInvoiceId ? await prisma.invoice.findUnique({ where: { id: creditNote.linkedInvoiceId } }) : null;
    const { reservation } = creditNote;
    if (!reservation || !linked || !creditNote.placeOfSupplyStateCode) throw new Error("Credit note is missing its booking or invoice");
    const seller = await creditNoteSeller(creditNote);
    const gst = gstDocumentContext(seller, creditNote.placeOfSupplyStateCode);
    const tax = (creditNote.totals as { taxBreakup?: InvoiceTaxBreakup } | null)?.taxBreakup ?? zeroTaxBreakup(creditNote.totalAmount);
    const pdfData: InvoicePDFData = {
      documentType: "CREDIT_NOTE",
      invoiceNumber: creditNote.invoiceNumber,
      invoiceDate: creditNote.issuedAt ?? creditNote.createdAt,
      gst: gst.pdf,
      sac: RENTING_SAC,
      paymentMode: "Refunded via ContCave",
      bookingId: reservation.bookingId,
      studioName: reservation.listing.title,
      bookingDate: reservation.startDate,
      durationLabel: `${reservation.startTime} - ${reservation.endTime}`,
      billedBy: seller.party,
      billedTo: v2CustomerParty(reservation, creditNote.user),
      lineItems: creditNote.lineItems as unknown as InvoiceLineItem[],
      amount: creditNote.amount,
      gstAmount: creditNote.gstAmount,
      taxBreakup: tax,
      totalAmount: creditNote.totalAmount,
      referenceLine: `Against tax invoice ${linked.invoiceNumber} dated ${formatDateIST(linked.issuedAt ?? linked.createdAt)}`,
      notes: [
        creditNote.financialCreditNote
          ? FINANCIAL_CREDIT_NOTE_NOTE
          : `This credit note reduces the value of tax invoice ${linked.invoiceNumber} by ${formatInr(creditNote.totalAmount)}, including GST of ${formatInr(creditNote.gstAmount ?? 0)}.`,
        ...(creditNote.pendingRecipientReversal ? [RECIPIENT_REVERSAL_NOTE] : []),
        ...supplierStatement(seller),
      ],
    };
    return (await renderAndStore(creditNote, pdfData)).invoice;
  }

  /**
   * Records a business customer's input-credit reversal on a credit note in one guarded write. It counts in GSTR-1 for the
   * month it is recorded (`reversalRecordedAt`), so a backdated customer date never changes a month already filed; the
   * customer's own date is kept beside it (`recipientReversedAt`).
   */
  static async recordRecipientReversal(invoiceIdInput: string, reversedAt: Date, recordedAt = new Date()): Promise<Invoice> {
    const invoiceId = assertObjectId(invoiceIdInput, "invoiceId");
    const note = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!note || note.documentType !== "CREDIT_NOTE") throw new UserFacingError("Credit note not found", 404);
    const problem = recipientReversalProblem(note, reversedAt, recordedAt);
    if (problem) throw new UserFacingError(problem);
    const updated = await prisma.invoice.updateMany({
      where: { id: invoiceId, pendingRecipientReversal: true, OR: [{ reversalRecordedAt: null }, { reversalRecordedAt: { isSet: false } }] },
      data: { reversalRecordedAt: recordedAt, recipientReversedAt: reversedAt },
    });
    if (updated.count === 0) throw new UserFacingError("The recipient's reversal is already recorded");
    return await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  }

  static async sendCustomerInvoice(transactionIdInput: string): Promise<Invoice> {
    const ensured = await this.ensureCustomerInvoiceForTransaction(assertObjectId(transactionIdInput, "transactionId"));
    return await this.emailCustomerInvoice(ensured);
  }

  private static async emailCustomerInvoice(ensured: MonthlyInvoiceResult): Promise<Invoice> {
    const invoice = await prisma.invoice.findUnique({
      where: { id: ensured.invoice.id },
      include: {
        user: true,
        reservation: { include: { listing: true } },
        transaction: true,
      },
    });

    if (!invoice?.reservation || !invoice.transaction) throw new Error("Invoice payment details are incomplete");
    if (invoice.emailSentAt) return invoice;
    if (!deliverableEmail(invoice.user.email)) {
      return await prisma.invoice.update({
        where: { id: invoice.id },
        data: { status: "DELIVERY_BLOCKED", emailError: "Recipient email is missing" },
      });
    }

    // The E2E transport is intentionally side-effect free. Mark delivery before
    // acquiring the production mail claim so a concurrently running local
    // reconciliation worker cannot leave a simulated delivery in RETRYING.
    if (isE2eEffectDisabled("E2E_DISABLE_EMAIL_SEND")) {
      await prisma.invoice.updateMany({
        where: {
          id: invoice.id,
          OR: [{ emailSentAt: null }, { emailSentAt: { isSet: false } }],
        },
        data: { status: "EMAIL_SENT", emailSentAt: new Date(), emailError: null },
      });
      return await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    }

    const claim = await prisma.invoice.updateMany({
      where: {
        id: invoice.id,
        AND: [
          { OR: [{ emailSentAt: null }, { emailSentAt: { isSet: false } }] },
          {
            OR: [
              { status: { not: "RETRYING" } },
              { status: "RETRYING", updatedAt: { lte: new Date(Date.now() - DELIVERY_CLAIM_TIMEOUT_MS) } },
            ],
          },
        ],
      },
      data: { status: "RETRYING", emailError: null },
    });
    if (claim.count !== 1) {
      const latest = await prisma.invoice.findUnique({ where: { id: invoice.id } });
      if (latest?.emailSentAt) return latest;
      throw new Error("Invoice email delivery is already in progress");
    }

    try {
      const attachment = ensured.attachment || await downloadInvoiceAttachment(invoice);
      if (!attachment) throw new Error("Invoice attachment unavailable");
      await sendCustomerPaymentInvoice({
        toEmail: invoice.user.email as string,
        toName: invoice.user.name || "Valued Customer",
        studioName: invoice.reservation.listing.title,
        bookingId: invoice.reservation.bookingId,
        paymentLabel: invoice.transactionIds.length > 0 ? "studio booking" : paymentLineLabel(invoice.transaction).toLowerCase(),
        startDate: formatDateIST(invoice.reservation.startDate),
        startTime: invoice.reservation.startTime,
        endTime: invoice.reservation.endTime,
        amount: invoice.totalAmount,
        studioLocation: actualLocationLabel(invoice.reservation.listing.actualLocation) || invoice.reservation.listing.locationValue,
        attachments: [attachment],
      });
      return await prisma.invoice.update({
        where: { id: invoice.id },
        data: { status: "EMAIL_SENT", emailSentAt: new Date(), emailError: null },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invoice email failed";
      await prisma.invoice.update({
        where: { id: invoice.id },
        data: { status: "EMAIL_FAILED", emailError: message.slice(0, 500), retryCount: { increment: 1 } },
      });
      throw error;
    }
  }

  static async ensureMonthlyOwnerInvoice(params: {
    ownerId: string;
    periodStart: Date;
    periodEnd: Date;
    documentType?: LegacyMonthlyInvoiceType;
  }): Promise<MonthlyInvoiceResult | null> {
    const ownerId = assertObjectId(params.ownerId, "ownerId");
    const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: monthlyOwnerSelect });
    if (!owner) throw new Error("Owner not found");

    const txns = await this.loadMonthlyOwnerTransactions(ownerId, params);
    const hasGstTransactions = txns.some((txn) => legacyMonthlyDocumentFor(txn) === "OWNER_MONTHLY_COMMISSION_INVOICE");
    const documentType = params.documentType || (hasGstTransactions ? "OWNER_MONTHLY_COMMISSION_INVOICE" : "OWNER_MONTHLY_BILL_OF_SUPPLY");
    return await this.issueMonthlyOwnerDocument({
      owner,
      gstProfile: memoize(() => decryptOwnerGstProfile(owner.paymentDetails)),
      periodStart: params.periodStart,
      periodEnd: params.periodEnd,
      documentType,
      transactions: txns.filter((txn) => legacyMonthlyDocumentFor(txn) === documentType),
    });
  }

  private static async loadMonthlyOwnerTransactions(ownerId: string, period: MonthlyPeriod): Promise<MonthlyTransaction[]> {
    return await prisma.transaction.findMany({
      where: {
        ...invoiceableTransactionWhere,
        reservationId: { not: null },
        reservation: {
          is: {
            ...monthlyBillableReservationWhere(period),
            listing: { userId: ownerId },
          },
        },
      },
      include: monthlyTransactionInclude,
      orderBy: { createdAt: "asc" },
    });
  }

  private static async issueMonthlyOwnerDocument(params: MonthlyPeriod & {
    owner: MonthlyOwner;
    gstProfile: () => OwnerGstProfile | null;
    documentType: LegacyMonthlyInvoiceType;
    transactions: MonthlyTransaction[];
  }): Promise<MonthlyInvoiceResult | null> {
    const { owner, documentType } = params;
    const relevantTxns = documentType === "OWNER_MONTHLY_BILL_OF_SUPPLY" ? params.transactions.filter((txn) => studioSupplyFor(txn) > 0) : params.transactions;
    const ownerId = owner.id;
    if (relevantTxns.length === 0) return null;

    const existing = await prisma.invoice.findFirst({
      where: { userId: ownerId, documentType, periodStart: { gte: params.periodStart, lte: params.periodEnd }, OR: [{ invoiceFlow: null }, { invoiceFlow: { isSet: false } }] },
      orderBy: { createdAt: "asc" },
    });
    const idempotencyKey = existing?.idempotencyKey || `${documentType}:${ownerId}:${getMonthKey(params.periodStart)}`;
    if (existing?.invoiceUrl && existing.storedAt) {
      return { invoice: existing, attachment: await downloadInvoiceAttachment(existing) };
    }

    const studioPayment = params.gstProfile();

    const issuedAt = params.periodEnd;
    const financialYear = getFinancialYear(issuedAt);
    const billingPeriod = getBillingPeriodLabel(params.periodStart, params.periodEnd);
    const ownerGstin = normalizeGstin(studioPayment?.gstin);
    const ownerGstinForCommission = documentType === "OWNER_MONTHLY_COMMISSION_INVOICE"
      ? assertLegacyGstin(ownerGstin, "Studio owner")
      : ownerGstin || null;
    /** A cancellation ContCave staff made on a legacy booking pays 20% commission: what was kept, less the studio's payout. */
    const keptCancellationFee = (txn: (typeof relevantTxns)[number]) => Boolean(txn.reservation?.cancellationTask && txn.payoutAmountToOwner != null);
    const commissionFor = (txn: (typeof relevantTxns)[number]) => {
      const stored = storedBreakdown(txn);
      if (stored) return roundMoney(stored.commission);
      if (keptCancellationFee(txn)) return roundMoney(txn.amount - (txn.refundedAmount ?? 0) - (txn.payoutAmountToOwner ?? 0));
      const base = roundMoney(txn.baseAmountBeforeGst || amountBeforeGst(txn.amount));
      return roundMoney(base * (PLATFORM_COMMISSION_PERCENT / 100));
    };

    const commissionAmount = roundMoney(relevantTxns.reduce((sum, txn) => sum + commissionFor(txn), 0));
    const billOfSupplyAmount = roundMoney(relevantTxns.reduce((sum, txn) => sum + studioSupplyFor(txn), 0));

    const amount = documentType === "OWNER_MONTHLY_COMMISSION_INVOICE" ? commissionAmount : billOfSupplyAmount;
    const taxBreakup = documentType === "OWNER_MONTHLY_COMMISSION_INVOICE"
      ? calculateTaxBreakup(commissionAmount, ARKANET_VENTURES_GST.gstin, ownerGstinForCommission!.slice(0, 2))
      : zeroTaxBreakup(billOfSupplyAmount);
    const gstAmount = documentType === "OWNER_MONTHLY_COMMISSION_INVOICE" ? taxBreakup.totalTax : 0;
    const totalAmount = roundMoney(amount + gstAmount);

    const ownerParty: InvoiceParty = {
      name: studioPayment?.companyName || owner.name || "Studio Owner",
      legalName: studioPayment?.companyName || owner.name || "Studio Owner",
      address: studioPayment?.companyAddress || owner.location || undefined,
      email: owner.email,
      phone: owner.phone,
      gstin: ownerGstinForCommission,
      label: documentType === "OWNER_MONTHLY_BILL_OF_SUPPLY" ? "Non-GST studio partner" : undefined,
    };

    const lineItems = reconcileLineItems(documentType === "OWNER_MONTHLY_COMMISSION_INVOICE"
      ? relevantTxns.map((txn) => {
        const commission = commissionFor(txn);
        return applyTaxRatesToLineItem({
          description: txn.bookingId || txn.reservation?.bookingId || "Booking",
          subText: `${txn.user.name || "Customer"} - ${txn.reservation?.listing.title || "Studio"}`,
          sac: DEFAULT_SAC_CODE,
          quantity: "1",
          rate: commission,
          taxableValue: commission,
        }, taxBreakup);
      })
      : relevantTxns.map((txn) => applyTaxRatesToLineItem({
        description: txn.bookingId || txn.reservation?.bookingId || "Studio service",
        subText: `${txn.user.name || "Customer"} - ${txn.reservation?.listing.title || "Studio"}`,
        sac: RENTING_SAC.code,
        quantity: "1",
        rate: studioSupplyFor(txn),
        taxableValue: studioSupplyFor(txn),
      }, taxBreakup)), taxBreakup);

    const pdfData: InvoicePDFData = {
      documentType,
      invoiceNumber: "",
      invoiceDate: issuedAt,
      placeOfSupply: documentType === "OWNER_MONTHLY_COMMISSION_INVOICE"
        ? `${GST_STATE_NAMES_BY_CODE[ownerGstinForCommission!.slice(0, 2)]} (${ownerGstinForCommission!.slice(0, 2)})`
        : billOfSupplyPlaceOfSupply(relevantTxns.map((txn) => txn.reservation?.listing.propertyStateCode), owner.location || "India"),
      billingPeriod,
      sac: documentType === "OWNER_MONTHLY_COMMISSION_INVOICE" ? { code: DEFAULT_SAC_CODE } : RENTING_SAC,
      billedBy: documentType === "OWNER_MONTHLY_COMMISSION_INVOICE" ? getArkanetParty() : ownerParty,
      billedTo: documentType === "OWNER_MONTHLY_COMMISSION_INVOICE" ? ownerParty : getArkanetParty(),
      lineItems,
      amount,
      gstAmount,
      taxBreakup,
      totalAmount,
      notes: documentType === "OWNER_MONTHLY_COMMISSION_INVOICE"
        ? [
          "Consolidated invoice for platform commission on bookings facilitated during the billing period.",
          `Commission is ${PLATFORM_COMMISSION_PERCENT}% of base booking value${relevantTxns.some(keptCancellationFee) ? `, or ${CANCELLATION_COMMISSION.pct * 100}% for cancelled bookings` : ""}. GST applies on the commission amount.`,
          "This month-end invoice formalises the platform commission for the billing period.",
          "Computer-generated invoice. Subject to Delhi jurisdiction.",
        ]
        : [
          "Bill of Supply for non-GST studio services facilitated through ContCave during the billing period.",
          "No GST is charged on this document because the studio partner is not GST-registered.",
          "Issued by the studio partner to Arkanet Ventures LLP for the billing period.",
          "Computer-generated document. Subject to Delhi jurisdiction.",
        ],
    };

    const seriesCode = documentType === "OWNER_MONTHLY_COMMISSION_INVOICE" ? undefined : await ownerSeriesCode(ownerId);
    const invoice = await createInvoiceWithIdempotency({
      idempotencyKey,
      create: async (tx) => {
      const allocated = await allocateInvoiceNumber(tx, {
        documentType,
        financialYear,
        ownerId: documentType === "OWNER_MONTHLY_COMMISSION_INVOICE" ? null : ownerId,
        ownerSeriesCode: seriesCode,
      });

      return await tx.invoice.create({
        data: {
          invoiceNumber: allocated.documentNumber,
          userId: ownerId,
          amount,
          gstAmount,
          totalAmount,
          taxableValue: taxBreakup.taxableValue,
          cgstRate: taxBreakup.cgstRate,
          cgstAmount: taxBreakup.cgstAmount,
          sgstRate: taxBreakup.sgstRate,
          sgstAmount: taxBreakup.sgstAmount,
          igstRate: taxBreakup.igstRate,
          igstAmount: taxBreakup.igstAmount,
          invoiceUrl: "",
          documentType,
          issuerType: documentType === "OWNER_MONTHLY_COMMISSION_INVOICE" ? "ARKANET" : "STUDIO",
          recipientType: documentType === "OWNER_MONTHLY_COMMISSION_INVOICE" ? "OWNER" : "ARKANET",
          financialYear,
          periodStart: params.periodStart,
          periodEnd: params.periodEnd,
          issuedAt,
          generatedAt: new Date(),
          sequence: allocated.sequence,
          idempotencyKey,
          status: "GENERATED",
          lineItems: lineItems as unknown as Prisma.InputJsonValue,
          totals: { amount, gstAmount, totalAmount, bookingCount: relevantTxns.length, taxBreakup } as unknown as Prisma.InputJsonObject,
        },
      });
      },
    });

    await auditInvoice(invoice, "INVOICE_GENERATED", { invoiceNumber: invoice.invoiceNumber, documentType });
    const stored = await renderAndStore(invoice, asIssued(pdfData, invoice));

    if (!owner.email) {
      const blocked = await prisma.invoice.update({
        where: { id: stored.invoice.id },
        data: { status: "DELIVERY_BLOCKED", emailError: "Owner email is missing" },
      });
      return { invoice: blocked, attachment: stored.attachment };
    }

    return stored;
  }

  private static async processOwnerLedger(owner: MonthlyOwner, gstProfile: () => OwnerGstProfile | null, ledger: OwnerLedger, params: MonthlyPeriod & { sendEmails?: boolean }) {
    const results: Array<{ ownerId: string; invoiceId?: string; documentType?: string; status: string; error?: string }> = [];
    let issued: { documents: Invoice[]; heldStateCodes: string[] };
    try {
      issued = await this.issueOwnerLedger(owner, gstProfile, ledger, params);
    } catch (error) {
      return [{ ownerId: owner.id, documentType: ledger.documentType, status: "FAILED", error: error instanceof Error ? error.message : String(error) }];
    }
    for (const stateCode of issued.heldStateCodes) {
      results.push({ ownerId: owner.id, documentType: ledger.documentType, status: "HELD", error: `ContCave has no GSTIN set for ${gstStateLabel(stateCode)}` });
    }
    for (const document of issued.documents) {
      try {
        const sent = params.sendEmails !== false && document.status !== "DELIVERY_BLOCKED" && !document.emailSentAt
          ? await this.sendInvoiceEmail(document.id)
          : document;
        results.push({ ownerId: owner.id, invoiceId: sent.id, documentType: sent.documentType, status: sent.status });
      } catch (error) {
        results.push({ ownerId: owner.id, invoiceId: document.id, documentType: document.documentType, status: "FAILED", error: error instanceof Error ? error.message : String(error) });
      }
    }
    return results;
  }

  /**
   * For V2 bookings: the owner's commission invoice or self-invoice for the month (once per owner, month and owner GSTIN
   * or studio state), and a credit note for what an earlier month's invoice billed that has since come down. Everything is
   * as at the month end: only documents issued by then count, so a later refund lands in a later month and rerunning an old
   * month never picks it up. Returns every such document of the owner's month, re-rendering any an interrupted run left,
   * and the states whose self-invoice waits for a ContCave GSTIN there.
   */
  private static async issueOwnerLedger(owner: MonthlyOwner, gstProfile: () => OwnerGstProfile | null, ledger: OwnerLedger, period: MonthlyPeriod) {
    const heldStateCodes = new Set<string>();
    const counted = await prisma.invoice.findMany({
      where: { ...bookingCountedWhere(period), reservation: { is: { ...v2BookingWhere, sellerType: ledger.sellerType, listing: { is: { userId: owner.id } } } } },
      select: { reservationId: true },
    });
    const reservationIds = [...new Set(counted.flatMap((document) => (document.reservationId ? [document.reservationId] : [])))];
    if (reservationIds.length > 0) {
      const { payments, targets } = await this.ownerLedgerTargets(reservationIds, ledger, period.periodEnd);
      const billed = await prisma.invoice.findMany({
        where: { userId: owner.id, ...ownerLedgerWhere(ledger), issuedAt: { lte: period.periodEnd }, ownerLines: { some: { transactionId: { in: payments.map((payment) => payment.id) } } } },
        select: { id: true, documentType: true, linkedInvoiceId: true, issuedAt: true, createdAt: true, ownerLines: true },
      });
      const adjustments = ledgerAdjustments(targets, billed.map((document) => ({
        id: document.id,
        kind: document.documentType === "CREDIT_NOTE" ? "CREDIT_NOTE" : "INVOICE",
        linkedInvoiceId: document.linkedInvoiceId,
        issuedAt: document.issuedAt ?? document.createdAt,
        lines: document.ownerLines,
      })));

      const paymentById = new Map(payments.map((payment) => [payment.id, payment]));
      const byParty = new Map<string, { party: OwnerDocumentParty; lines: OwnerLineValue[] }>();
      for (const line of adjustments.invoiceLines) {
        const party = ownerDocumentParty(ledger, paymentById.get(line.transactionId)!, owner, gstProfile);
        if (ledger.reverseCharge && !contcaveGstinIn(party.placeOfSupplyStateCode)) {
          heldStateCodes.add(party.placeOfSupplyStateCode);
          continue;
        }
        const group = byParty.get(ownerPartyKey(party)) ?? { party, lines: [] };
        byParty.set(ownerPartyKey(party), { ...group, lines: [...group.lines, line] });
      }
      const month = getMonthKey(period.periodStart);
      for (const [key, { party, lines }] of byParty) {
        await this.createOwnerDocument({ owner, period, ledger, party, lines, idempotencyKey: `${ledger.documentType}:V2:${owner.id}:${month}:${key}` });
      }
      const targetByPayment = new Map(targets.map((target) => [target.transactionId, target.amount]));
      const deducted = new Map(payments.map((payment) => [payment.id, transactionPayoutBreakdown(payment.metadata)?.commission ?? null]));
      for (const credit of adjustments.credits) {
        const linked = await prisma.invoice.findUniqueOrThrow({ where: { id: credit.linkedInvoiceId } });
        await this.createOwnerDocument({
          owner,
          period,
          ledger,
          party: { studio: (linked.totals as { studio: InvoiceParty }).studio, placeOfSupplyStateCode: linked.placeOfSupplyStateCode! },
          lines: credit.lines,
          linked: { invoice: linked, targets: targetByPayment, deducted },
          idempotencyKey: `CREDIT_NOTE:V2:${owner.id}:${month}:${linked.id}`,
        });
      }
    }

    const documents = await prisma.invoice.findMany({
      where: { userId: owner.id, ...ownerLedgerWhere(ledger), periodStart: { gte: period.periodStart, lte: period.periodEnd } },
      orderBy: { createdAt: "asc" },
    });
    const rendered: Invoice[] = [];
    for (const document of documents) rendered.push(document.storedAt && document.invoiceUrl ? document : await this.renderOwnerDocument(document.id));
    return { documents: rendered, heldStateCodes: [...heldStateCodes] };
  }

  /** The invoiced payments of these bookings and what each owes its owner document as at `at`. */
  private static async ownerLedgerTargets(reservationIds: string[], ledger: OwnerLedger, at: Date): Promise<{ payments: OwnerPayment[]; targets: OwnerLineValue[] }> {
    const issuedBy = { reservationId: { in: reservationIds }, issuedAt: { lte: at } };
    const [bookings, customerInvoices] = await Promise.all([
      prisma.reservation.findMany({ where: { id: { in: reservationIds } }, select: { id: true, status: true, cancelledAt: true, noShowAt: true } }),
      prisma.invoice.findMany({ where: { ...issuedBy, documentType: { in: CUSTOMER_INVOICE_TYPES } }, select: { id: true, transactionId: true, transactionIds: true } }),
    ]);
    const invoices = customerInvoices.map((invoice) => ({ id: invoice.id, transactionIds: invoiceCoveredTransactionIds(invoice) }));
    const paymentIds = [...new Set(invoices.flatMap((invoice) => invoice.transactionIds))];
    const payments = await prisma.transaction.findMany({ where: { id: { in: paymentIds } }, select: ownerPaymentSelect, orderBy: { createdAt: "asc" } });
    const billable = payments.map((payment) => ({ ...payment, reservationId: payment.reservationId!, bookingId: payment.reservation?.bookingId ?? payment.bookingId ?? "" }));
    const feeBookingIds = new Set(bookings.filter((booking) => keptFeeBy(booking, at)).map((booking) => booking.id));

    if (ledger.reverseCharge) {
      const refunds = await prisma.paymentRefund.findMany({ where: { transactionId: { in: paymentIds }, status: "SUCCEEDED", documentedAt: { lte: at } }, select: { transactionId: true, amount: true } });
      return { payments, targets: studioShareTargets(billable, { feeBookingIds, refunds }) };
    }
    const [creditNotes, refundVouchers] = await Promise.all([
      prisma.invoice.findMany({ where: { ...issuedBy, documentType: "CREDIT_NOTE", recipientType: "CUSTOMER" }, select: { linkedInvoiceId: true, totalAmount: true } }),
      prisma.paymentVoucher.findMany({ where: { ...issuedBy, voucherType: "REFUND_VOUCHER" }, select: { transactionId: true, amount: true } }),
    ]);
    const targets = commissionTargets(billable, {
      feeBookingIds,
      refundVouchers: refundVouchers.flatMap((voucher) => (voucher.transactionId ? [{ transactionId: voucher.transactionId, amount: voucher.amount }] : [])),
      invoices,
      creditNotes: creditNotes.flatMap((note) => (note.linkedInvoiceId ? [{ linkedInvoiceId: note.linkedInvoiceId, amount: note.totalAmount }] : [])),
    });
    return { payments, targets };
  }

  /**
   * One V2 commission invoice or self-invoice, or with `linked` a credit note against that document, dated the month's last
   * day in ContCave's own series. A commission credit note also records what the studio is still owed through its next payout.
   */
  private static async createOwnerDocument(params: {
    owner: MonthlyOwner;
    period: MonthlyPeriod;
    ledger: OwnerLedger;
    party: OwnerDocumentParty;
    lines: OwnerLineValue[];
    linked?: { invoice: Invoice; targets: Map<string, number>; deducted: Map<string, number | null> };
    idempotencyKey: string;
  }) {
    const { owner, period, ledger, lines, idempotencyKey } = params;
    const { placeOfSupplyStateCode } = params.party;
    const linked = params.linked?.invoice;
    if (await prisma.invoice.findFirst({ where: { idempotencyKey }, select: { id: true } })) return;
    const contcave = contcaveDocumentSeller();
    const recipientGstin = ledger.reverseCharge ? contcaveGstinIn(placeOfSupplyStateCode) : assertValidGstin(params.party.studio.gstin, "Studio owner");
    const gst = ledger.reverseCharge ? reverseChargeContext(params.party.studio, placeOfSupplyStateCode) : gstDocumentContext(contcave, placeOfSupplyStateCode);
    const issuedAt = period.periodEnd;
    const financialYear = getFinancialYear(issuedAt);
    const financial = Boolean(linked) && isFinancialCreditNote(linked!.issuedAt ?? linked!.createdAt, issuedAt);
    const amount = roundMoney(lines.reduce((sum, line) => sum + line.amount, 0));
    const tax = financial ? zeroTaxBreakup(amount) : exclusiveTaxBreakup(amount, isIntraState(gst.taxHead));
    // ContCave pays reverse charge GST to the government itself, so it is never part of what the studio is owed.
    const totalAmount = ledger.reverseCharge ? amount : roundMoney(amount + tax.totalTax);
    const lineItems = reconcileLineItems(lines.map((line) => applyTaxRatesToLineItem({
      description: line.bookingId,
      subText: ledger.reverseCharge
        ? linked ? `Credit against self-invoice ${linked.invoiceNumber}` : "Studio share"
        : linked ? `Commission credit against invoice ${linked.invoiceNumber}` : "Platform commission",
      sac: ledger.reverseCharge ? RENTING_SAC.code : DEFAULT_SAC_CODE,
      quantity: "1",
      rate: line.amount,
      taxableValue: line.amount,
    }, tax)), tax);
    const studio: InvoiceParty = { ...params.party.studio, email: owner.email, phone: owner.phone, ...(ledger.reverseCharge ? {} : { stateLabel: gstStateLabel(placeOfSupplyStateCode) }) };
    const creditNoteFields = params.linked
      ? {
        linkedInvoiceId: params.linked.invoice.id,
        financialCreditNote: financial,
        ...(ledger.reverseCharge
          ? { pendingRecipientReversal: false }
          : {
            pendingRecipientReversal: !financial,
            payoutCreditDue: payoutCreditDue({ lines, targets: params.linked.targets, deducted: params.linked.deducted, financial }),
            payoutCreditPaid: 0,
          }),
      }
      : {};

    const document = await createInvoiceWithIdempotency({
      idempotencyKey,
      create: async (tx) => {
        const kind = linked ? "CREDIT_NOTE" : ledger.reverseCharge ? "SELF_INVOICE" : "TAX_INVOICE";
        const allocated = await allocateDocumentNumber(tx, { kind, seller: contcave, financialYear });
        return await tx.invoice.create({
          data: {
            ...gst.stored,
            invoiceNumber: allocated.documentNumber,
            userId: owner.id,
            amount,
            gstAmount: tax.totalTax,
            totalAmount,
            taxableValue: tax.taxableValue,
            cgstRate: tax.cgstRate,
            cgstAmount: tax.cgstAmount,
            sgstRate: tax.sgstRate,
            sgstAmount: tax.sgstAmount,
            igstRate: tax.igstRate,
            igstAmount: tax.igstAmount,
            invoiceUrl: "",
            documentType: linked ? "CREDIT_NOTE" : ledger.documentType,
            issuerType: "ARKANET",
            recipientType: "OWNER",
            financialYear,
            periodStart: period.periodStart,
            periodEnd: period.periodEnd,
            issuedAt,
            generatedAt: new Date(),
            sequence: allocated.sequence,
            idempotencyKey,
            status: "GENERATED",
            lineItems: lineItems as unknown as Prisma.InputJsonValue,
            totals: { amount, gstAmount: tax.totalTax, totalAmount, bookingCount: new Set(lines.map((line) => line.reservationId)).size, taxBreakup: tax, studio } as unknown as Prisma.InputJsonObject,
            invoiceFlow: "V2",
            recipientGstin,
            ownerLines: lines,
            ...creditNoteFields,
          },
        });
      },
    });
    await auditInvoice(document, "INVOICE_GENERATED", { invoiceNumber: document.invoiceNumber, documentType: document.documentType, ...(linked ? { linkedInvoice: linked.invoiceNumber } : {}) });
  }

  /** Renders a V2 commission invoice, self-invoice or credit note against one from its stored row. */
  private static async renderOwnerDocument(invoiceId: string): Promise<Invoice> {
    const document = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    const { taxBreakup, studio } = document.totals as { taxBreakup: InvoiceTaxBreakup; studio: InvoiceParty };
    const reverseCharge = Boolean(document.reverseCharge);
    const placeOfSupplyStateCode = document.placeOfSupplyStateCode!;
    const linked = document.linkedInvoiceId ? await prisma.invoice.findUniqueOrThrow({ where: { id: document.linkedInvoiceId } }) : null;
    const contcave = reverseCharge ? { ...getArkanetParty(), gstin: document.recipientGstin } : getArkanetParty();
    const pdfData: InvoicePDFData = {
      documentType: document.documentType,
      invoiceNumber: document.invoiceNumber,
      invoiceDate: document.issuedAt ?? document.createdAt,
      billingPeriod: document.periodStart && document.periodEnd ? getBillingPeriodLabel(document.periodStart, document.periodEnd) : null,
      gst: {
        taxHead: taxHeadFor(document.sellerStateCode ?? ARKANET_VENTURES_GST.stateCode, placeOfSupplyStateCode),
        placeOfSupply: gstStateLabel(placeOfSupplyStateCode),
        reverseCharge,
        issuedOnBehalfOf: null,
      },
      sac: reverseCharge ? RENTING_SAC : { code: DEFAULT_SAC_CODE },
      billedBy: reverseCharge ? studio : contcave,
      billedTo: reverseCharge ? contcave : studio,
      lineItems: document.lineItems as unknown as InvoiceLineItem[],
      amount: document.amount,
      gstAmount: document.gstAmount ?? 0,
      taxBreakup,
      totalAmount: document.totalAmount,
      referenceLine: linked ? `Against ${reverseCharge ? "self-invoice" : "commission invoice"} ${linked.invoiceNumber} dated ${formatDateIST(linked.issuedAt ?? linked.createdAt)}` : null,
      notes: linked ? ownerCreditNoteNotes(document, linked) : reverseCharge ? selfInvoiceNotes(document) : COMMISSION_INVOICE_NOTES,
    };
    const stored = await renderAndStore(document, pdfData);
    if (deliverableEmail(studio.email)) return stored.invoice;
    return await prisma.invoice.update({ where: { id: document.id }, data: { status: "DELIVERY_BLOCKED", emailError: "Owner email is missing" } });
  }

  static async sendInvoiceEmail(invoiceIdInput: string): Promise<Invoice> {
    const invoiceId = assertObjectId(invoiceIdInput, "invoiceId");
    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { user: true },
    });

    if (!invoice) throw new Error("Invoice not found");
    if (invoice.emailSentAt) return invoice;
    if (!invoice.invoiceUrl) throw new Error("Invoice PDF is not stored");
    if (!deliverableEmail(invoice.user.email)) {
      return await prisma.invoice.update({
        where: { id: invoice.id },
        data: { status: "DELIVERY_BLOCKED", emailError: "Recipient email is missing" },
      });
    }
    const claim = await prisma.invoice.updateMany({
      where: {
        id: invoice.id,
        AND: [
          { OR: [{ emailSentAt: null }, { emailSentAt: { isSet: false } }] },
          {
            OR: [
              { status: { not: "RETRYING" } },
              { status: "RETRYING", updatedAt: { lte: new Date(Date.now() - DELIVERY_CLAIM_TIMEOUT_MS) } },
            ],
          },
        ],
      },
      data: {
        status: "RETRYING",
        emailError: null,
      },
    });
    if (claim.count !== 1) {
      const latest = await prisma.invoice.findUnique({ where: { id: invoice.id } });
      if (latest?.emailSentAt) return latest;
      throw new Error("Invoice email delivery is already in progress");
    }

    if (isE2eEffectDisabled("E2E_DISABLE_EMAIL_SEND")) {
      const sent = await prisma.invoice.update({
        where: { id: invoice.id },
        data: { status: "EMAIL_SENT", emailSentAt: new Date(), emailError: null },
      });
      await auditInvoice(sent, "INVOICE_EMAIL_SENT", { invoiceNumber: sent.invoiceNumber, skipped: true });
      return sent;
    }

    try {
      const attachment = await downloadInvoiceAttachment(invoice);
      if (!attachment) throw new Error("Invoice attachment unavailable");
      if (!process.env.MAILERSEND_API_KEY) {
        throw new Error("MailerSend API key is missing");
      }

      await sendEmail({
        toEmail: invoice.user.email as string,
        toName: invoice.user.name || "",
        subject: getInvoiceEmailSubject(invoice),
        html: getInvoiceEmailHtml(invoice, invoice.user.name),
        attachments: [attachment],
      });

      const sent = await prisma.invoice.update({
        where: { id: invoice.id },
        data: { status: "EMAIL_SENT", emailSentAt: new Date(), emailError: null },
      });
      await auditInvoice(sent, "INVOICE_EMAIL_SENT", { invoiceNumber: sent.invoiceNumber });
      return sent;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invoice email failed";
      const failed = await prisma.invoice.update({
        where: { id: invoice.id },
        data: {
          status: "EMAIL_FAILED",
          emailError: message.slice(0, 500),
          retryCount: { increment: 1 },
        },
      });
      await auditInvoice(failed, "INVOICE_EMAIL_FAILED", { invoiceNumber: failed.invoiceNumber, error: message.slice(0, 300) });
      throw error;
    }
  }

  static async retryFailedInvoiceEmail(invoiceId: string): Promise<Invoice> {
    const invoice = await prisma.invoice.findUnique({ where: { id: assertObjectId(invoiceId, "invoiceId") } });
    if (!invoice) throw new Error("Invoice not found");
    if (invoice.retryCount >= MAX_RETRY_COUNT) throw new Error("Invoice email retry limit reached");
    if (!invoice.invoiceUrl) {
      if (CUSTOMER_INVOICE_TYPES.includes(invoice.documentType) && invoice.transactionId) {
        await this.ensureCustomerInvoiceForTransaction(invoice.transactionId);
        return await this.retryFailedInvoiceEmail(invoice.id);
      }

      if (invoice.invoiceFlow === "V2" && invoice.recipientType === "OWNER") {
        await this.renderOwnerDocument(invoice.id);
        return await this.retryFailedInvoiceEmail(invoice.id);
      }

      if (invoice.documentType === "CREDIT_NOTE") {
        await this.renderCreditNote(invoice.id);
        if (invoice.emailSkipped) return await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
        return await this.retryFailedInvoiceEmail(invoice.id);
      }

      if (
        (invoice.documentType === "OWNER_MONTHLY_COMMISSION_INVOICE" || invoice.documentType === "OWNER_MONTHLY_BILL_OF_SUPPLY")
        && invoice.periodStart
        && invoice.periodEnd
      ) {
        await this.ensureMonthlyOwnerInvoice({
          ownerId: invoice.userId,
          periodStart: invoice.periodStart,
          periodEnd: invoice.periodEnd,
          documentType: invoice.documentType,
        });
        return await this.retryFailedInvoiceEmail(invoice.id);
      }

      throw new Error("Invoice PDF is not stored and cannot be regenerated");
    }
    if (CUSTOMER_INVOICE_TYPES.includes(invoice.documentType) && invoice.transactionId) {
      return await this.sendCustomerInvoice(invoice.transactionId);
    }
    return await this.sendInvoiceEmail(invoice.id);
  }

  static async issueBookingEndInvoices(reservationIdInput: string): Promise<Array<{ invoiceId?: string; ok: boolean; error?: string }>> {
    const reservationId = assertObjectId(reservationIdInput, "reservationId");
    const outcomes = await this.issueUncoveredCustomerInvoices(reservationId);
    const results: Array<{ invoiceId?: string; ok: boolean; error?: string }> = [];
    for (const outcome of outcomes) {
      if (!outcome.ok) {
        results.push(outcome);
        continue;
      }
      try {
        const invoice = await this.emailCustomerInvoice(outcome.issued);
        results.push({ invoiceId: invoice.id, ok: true });
      } catch (error) {
        console.error("[InvoiceService] Booking-end invoice email failed", { reservationId, error });
        results.push({ invoiceId: outcome.issued.invoice.id, ok: false, error: error instanceof Error ? error.message : String(error) });
      }
    }
    return results;
  }

  static async issueMissingBookingEndInvoices(limit = 500, reservationId?: string) {
    const since = new Date(Date.now() - BOOKING_END_INVOICE_SWEEP_DAYS * 24 * 60 * 60 * 1000);
    const refunded = await prisma.paymentRefund.findMany({ where: { OR: [{ documentedAt: { gte: since } }, { status: "FAILED", updatedAt: { gte: since } }], ...(reservationId ? { reservationId } : {}) }, select: { reservationId: true } });
    const reservations = await prisma.reservation.findMany({
      where: {
        ...(reservationId ? { id: reservationId } : {}),
        OR: [
          // A booking's invoice waits for its refunds, which can take longer than the window.
          { status: { in: ["COMPLETED", "NO_SHOW", "CANCELLED", "PARTIALLY_REFUNDED"] }, id: { in: refunded.map((refund) => refund.reservationId) } },
          { status: "COMPLETED", completedAt: { gte: since } },
          { status: "NO_SHOW", noShowAt: { gte: since } },
          // Legacy bookings were cancelled outside the app before staff could do it here; those are not invoiced now.
          { status: { in: ["CANCELLED", "PARTIALLY_REFUNDED"] }, cancelledAt: { gte: since }, OR: [{ invoiceFlow: "V2" }, { cancellationNotifiedAt: { not: null } }] },
        ],
        Transaction: { some: invoiceableTransactionWhere },
      },
      select: { id: true },
      orderBy: { updatedAt: "desc" },
      take: limit,
    });

    const results: Array<{ reservationId: string; ok: boolean }> = [];
    for (const reservation of reservations) {
      const issued = await this.issueBookingEndInvoices(reservation.id);
      if (issued.length > 0) results.push({ reservationId: reservation.id, ok: issued.every((item) => item.ok) });
    }
    return results;
  }

  static async processMonthlyOwnerInvoices(params: {
    periodStart: Date;
    periodEnd: Date;
    sendEmails?: boolean;
    ownerIds?: string[];
  }) {
    // The OR stays inside one relation path: Prisma's MongoDB connector gives sibling `listings` lookups one name, so the second overwrites the first.
    const ownerWhere: Prisma.UserWhereInput = {
      role: "OWNER",
      ...(params.ownerIds ? { id: { in: params.ownerIds } } : {}),
      listings: {
        some: {
          reservations: {
            some: {
              OR: [
                { ...monthlyBillableReservationWhere(params), Transaction: { some: invoiceableTransactionWhere } },
                { ...v2BookingWhere, invoices: { some: bookingCountedWhere(params) } },
              ],
            },
          },
        },
      },
    };

    const results: Array<{ ownerId: string; invoiceId?: string; documentType?: string; status: string; error?: string }> = [];

    for (let cursor: string | undefined; ;) {
      const owners = await prisma.user.findMany({
        where: cursor ? { AND: [ownerWhere, { id: { gt: cursor } }] } : ownerWhere,
        select: monthlyOwnerSelect,
        orderBy: { id: "asc" },
        take: MONTHLY_OWNER_PAGE_SIZE,
      });

      for (const owner of owners) {
        const gstProfile = memoize(() => decryptOwnerGstProfile(owner.paymentDetails));
        for (const ledger of Object.values(OWNER_LEDGERS)) results.push(...await this.processOwnerLedger(owner, gstProfile, ledger, params));
        let transactions: MonthlyTransaction[];
        try {
          transactions = await this.loadMonthlyOwnerTransactions(owner.id, params);
        } catch (error) {
          results.push({ ownerId: owner.id, status: "FAILED", error: error instanceof Error ? error.message : String(error) });
          continue;
        }
        for (const documentType of LEGACY_MONTHLY_INVOICE_TYPES) {
          try {
            const result = await this.issueMonthlyOwnerDocument({
              owner,
              gstProfile,
              periodStart: params.periodStart,
              periodEnd: params.periodEnd,
              documentType,
              transactions: transactions.filter((txn) => legacyMonthlyDocumentFor(txn) === documentType),
            });
            if (!result) continue;
            let invoice = result.invoice;
            if (params.sendEmails !== false && invoice.status !== "DELIVERY_BLOCKED" && !invoice.emailSentAt) {
              invoice = await this.sendInvoiceEmail(invoice.id);
            }
            results.push({ ownerId: owner.id, invoiceId: invoice.id, documentType, status: invoice.status });
          } catch (error) {
            results.push({
              ownerId: owner.id,
              documentType,
              status: "FAILED",
              error: error instanceof Error ? error.message : String(error),
            });
          }
        }
      }

      if (owners.length < MONTHLY_OWNER_PAGE_SIZE) break;
      cursor = owners[owners.length - 1].id;
    }

    return results;
  }

  static async retryPendingInvoiceEmails(limit = 100) {
    const retryCutoff = new Date(Date.now() - 5 * 60 * 1000);
    const invoices = await prisma.invoice.findMany({
      where: {
        invoiceUrl: { not: "" },
        AND: [
          { OR: [{ emailSentAt: null }, { emailSentAt: { isSet: false } }] },
          {
            OR: [
              { documentType: { in: [...OWNER_MONTHLY_INVOICE_TYPES, "CREDIT_NOTE"] } },
              {
                documentType: { in: CUSTOMER_INVOICE_TYPES },
                transactionId: { not: null },
                reservation: { is: settledReservationWhere },
              },
            ],
          },
        ],
        OR: [
          { status: "EMAIL_FAILED" },
          { status: { in: ["EMAIL_PENDING", "RETRYING"] }, updatedAt: { lte: retryCutoff } },
        ],
        retryCount: { lt: MAX_RETRY_COUNT },
      },
      take: limit,
      orderBy: { updatedAt: "asc" },
    });

    const results: Array<{ invoiceId: string; ok: boolean; error?: string }> = [];
    for (const invoice of invoices) {
      try {
        if (invoice.transactionId && CUSTOMER_INVOICE_TYPES.includes(invoice.documentType)) {
          await this.sendCustomerInvoice(invoice.transactionId);
        } else {
          await this.sendInvoiceEmail(invoice.id);
        }
        results.push({ invoiceId: invoice.id, ok: true });
      } catch (error) {
        results.push({
          invoiceId: invoice.id,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return results;
  }
}
