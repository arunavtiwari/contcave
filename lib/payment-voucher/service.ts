import { PaymentVoucher, PaymentVoucherType, Prisma } from "@prisma/client";

import { RENTING_SAC } from "@/constants/gst";
import { metadataObject } from "@/lib/db/json";
import { isE2eEffectDisabled } from "@/lib/e2e-guards";
import { escapeEmailHtml } from "@/lib/email/html";
import { AttachmentInput, sendEmail } from "@/lib/email/mailer";
import { deliverableEmail } from "@/lib/email/placeholder";
import { v2CustomerParty } from "@/lib/invoice/customerSnapshot";
import { damageReceiptPdfData, isV2DamagePayment } from "@/lib/invoice/damageReceipt";
import { formatDocumentNumber } from "@/lib/invoice/documentNumber";
import { paymentLineLabel } from "@/lib/invoice/documentTypes";
import { exclusiveTaxBreakup } from "@/lib/invoice/exclusiveTaxBreakup";
import { getFinancialYear } from "@/lib/invoice/financialYear";
import { invoiceFlowStamp, isV2 } from "@/lib/invoice/flow";
import {
  assertPropertyStateCode,
  contcaveDocumentSeller,
  type DocumentSeller,
  type GstDocumentContext,
  gstDocumentContext,
  inclusiveTaxFor,
  resolveDocumentSeller,
  supplierStatement,
} from "@/lib/invoice/gstDocument";
import { generateInvoicePDFBlob, type InvoicePDFData, type InvoiceTaxBreakup } from "@/lib/invoice/pdfBlob";
import { contcaveGstinIn, REVERSE_CHARGE_STATE_CODES, reverseChargeContext, unregisteredSupplier } from "@/lib/invoice/reverseCharge";
import { allocateDocumentNumber } from "@/lib/invoice/sellerSeries";
import { isIntraState } from "@/lib/invoice/taxHead";
import { decryptOwnerGstProfile, ownerGstSelect } from "@/lib/payment-details";
import { gstOwnerFor } from "@/lib/payout/utils";
import prisma from "@/lib/prismadb";
import { readPrivateDocument, toPrivateDocumentRef, uploadPrivateDocument } from "@/lib/storage/privateDocuments";
import { withTransientRetry } from "@/lib/transient-retry";
import { getValidatedBaseUrl } from "@/lib/utils";

import { payoutVoucherPdfData, reverseChargePayoutOf } from "./payoutVoucher";
import { generateVoucherPDFBuffer, VoucherPdfData } from "./pdfBlob";

const MAX_RETRY_COUNT = 5;
const DELIVERY_CLAIM_TIMEOUT_MS = 10 * 60 * 1000;
const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

type TxClient = Prisma.TransactionClient;

type VoucherResult = {
  voucher: PaymentVoucher;
  attachment?: AttachmentInput;
};

const e2eAttachmentCache = new Map<string, AttachmentInput>();

function assertObjectId(value: string, fieldName: string) {
  const normalized = value.trim();
  if (!OBJECT_ID_PATTERN.test(normalized)) throw new Error(`${fieldName} must be a valid id`);
  return normalized;
}

function seriesFor(type: PaymentVoucherType) {
  return type === "REFUND_VOUCHER" ? "RFV" : "RV";
}

const voucherTransactionInclude = {
  user: true,
  listing: { include: { user: { select: { id: true, name: true, phone: true, email: true, location: true, paymentDetails: { select: ownerGstSelect } } } } },
  reservation: {
    include: {
      billingDetail: true,
      listing: { include: { user: { select: { phone: true, email: true } } } },
    },
  },
  additionalCharge: { select: { note: true } },
} satisfies Prisma.TransactionInclude;

type VoucherTransaction = Prisma.TransactionGetPayload<{ include: typeof voucherTransactionInclude }>;

type VoucherTax = { gst: GstDocumentContext; tax: InvoiceTaxBreakup };
type V2Voucher = VoucherTax & { seller: DocumentSeller };

/**
 * A payment that never became a booking (slot conflict) has no stamped seller, so it is stamped here the way its
 * booking would have been at payment: the studio when the owner is GST-registered with a valid GSTIN, else ContCave.
 * A refund voucher whose receipt was issued on the legacy flow (no seller recorded) stays legacy with it.
 */
function unbookedPaymentStamp(transaction: VoucherTransaction, linkedReceipt: Pick<PaymentVoucher, "sellerGstin"> | null) {
  const owner = transaction.listing?.user;
  if (!owner || (linkedReceipt && !linkedReceipt.sellerGstin)) return null;
  const profile = decryptOwnerGstProfile(owner.paymentDetails);
  return invoiceFlowStamp({ gstOwnedBy: gstOwnerFor(profile), profile, ownerName: owner.name });
}

async function v2VoucherContext(transaction: VoucherTransaction, amount: number, linkedReceipt: Pick<PaymentVoucher, "sellerGstin"> | null): Promise<V2Voucher | null> {
  const reservation = transaction.reservation;
  const stamp = reservation ?? unbookedPaymentStamp(transaction, linkedReceipt);
  const listing = reservation?.listing ?? transaction.listing;
  if (!stamp || !listing?.user || !isV2(stamp)) return null;
  const seller = await resolveDocumentSeller(stamp, listing.user, listing.locationValue);
  const gst = gstDocumentContext(seller, assertPropertyStateCode(listing.propertyStateCode));
  return { seller, gst, tax: inclusiveTaxFor(amount, gst.taxHead) };
}

/** Who the voucher is billed to: the booking's recorded buyer, or for an unbooked payment the details given at checkout. */
function voucherBuyer(transaction: VoucherTransaction) {
  if (transaction.reservation) return transaction.reservation;
  const billingSnapshot = metadataObject(transaction.metadata).billingSnapshot;
  return { billingSnapshot: typeof billingSnapshot === "string" ? parseJson(billingSnapshot) : billingSnapshot ?? null, billingDetail: null };
}

function parseJson(value: string): Prisma.JsonValue | null {
  try {
    return JSON.parse(value) as Prisma.JsonValue;
  } catch {
    return null;
  }
}

/** V2 vouchers print on the shared tax-document layout, in the real seller's name with the GST on the amount. */
async function renderV2Voucher(data: VoucherPdfData, v2: V2Voucher, transaction: VoucherTransaction, receiptVoucherNumber?: string) {
  const refund = data.voucherType === "REFUND_VOUCHER";
  const label = paymentLineLabel(transaction).toLowerCase();
  const { tax } = v2;
  const pdfData: InvoicePDFData = {
    documentType: data.voucherType,
    invoiceNumber: data.voucherNumber,
    invoiceDate: data.issuedAt,
    paymentMode: "Collected via ContCave",
    bookingId: data.bookingId,
    studioName: data.studioName,
    bookingDate: data.bookingDate,
    durationLabel: data.bookingTime,
    billedBy: v2.seller.party,
    billedTo: v2CustomerParty(voucherBuyer(transaction), transaction.user),
    lineItems: [{
      description: refund ? `Refund of advance for ${label}` : `Advance for ${label}`,
      subText: data.paymentRef ? `Payment reference ${data.paymentRef}` : null,
      sac: RENTING_SAC.code,
      quantity: "1",
      rate: tax.taxableValue,
      taxableValue: tax.taxableValue,
      cgstRate: tax.cgstRate,
      cgstAmount: tax.cgstAmount,
      sgstRate: tax.sgstRate,
      sgstAmount: tax.sgstAmount,
      igstRate: tax.igstRate,
      igstAmount: tax.igstAmount,
    }],
    amount: tax.taxableValue,
    gstAmount: tax.totalTax,
    taxBreakup: tax,
    totalAmount: data.amount,
    sac: RENTING_SAC,
    gst: v2.gst.pdf,
    referenceLine: refund && receiptVoucherNumber ? `Against receipt voucher ${receiptVoucherNumber}` : null,
    notes: [
      ...(data.note ? [data.note] : []),
      refund
        ? "This refund voucher returns an advance received for this booking. It is not a tax invoice."
        : "This receipt voucher records an advance received for this booking. It is not a tax invoice; your tax invoice is issued when your booking ends.",
      ...supplierStatement(v2.seller),
    ],
  };
  return Buffer.from(await (await generateInvoicePDFBlob(pdfData)).arrayBuffer());
}

function storedVoucherTax({ gst, tax }: VoucherTax) {
  return {
    ...gst.stored,
    taxableValue: tax.taxableValue,
    gstAmount: tax.totalTax,
    cgstRate: tax.cgstRate,
    cgstAmount: tax.cgstAmount,
    sgstRate: tax.sgstRate,
    sgstAmount: tax.sgstAmount,
    igstRate: tax.igstRate,
    igstAmount: tax.igstAmount,
  };
}

/** A damage receipt is issued in the booking's recorded seller's name, on that seller's own DAMAGE_RECEIPT series. */
async function damageReceiptSeller(transaction: VoucherTransaction): Promise<DocumentSeller> {
  const reservation = transaction.reservation;
  if (!reservation || !isV2DamagePayment(reservation, transaction)) {
    throw new Error("Damage receipts are issued only for damage charges on V2 bookings");
  }
  return await resolveDocumentSeller(reservation, reservation.listing.user, reservation.listing.locationValue);
}

const damageReceiptSellerFields = (seller: DocumentSeller) => ({
  sellerGstin: seller.gstin,
  sellerLegalName: seller.legalName,
  sellerStateCode: seller.stateCode,
  gstAmount: 0,
});

async function renderDamageReceipt(data: VoucherPdfData, seller: DocumentSeller, transaction: VoucherTransaction) {
  if (!transaction.reservation) throw new Error("Damage receipt has no booking");
  const pdfData = damageReceiptPdfData({
    receiptNumber: data.voucherNumber,
    issuedAt: data.issuedAt,
    amount: data.amount,
    issuedBy: seller.party,
    receivedFrom: v2CustomerParty(transaction.reservation, transaction.user),
    issuedOnBehalfOf: seller.type === "STUDIO" ? seller.legalName : null,
    bookingId: data.bookingId ?? null,
    studioName: data.studioName,
    bookingDate: data.bookingDate,
    durationLabel: data.bookingTime,
    claimDescription: transaction.additionalCharge?.note ?? null,
    paymentRef: data.paymentRef ?? null,
  });
  return Buffer.from(await (await generateInvoicePDFBlob(pdfData)).arrayBuffer());
}

/** One refund from one payment: several partial refunds of a payment each get their own voucher, idempotent per Cashfree refund id. */
export type VoucherRefund = { refundId: string; amount: number; emailSkipped?: boolean };

function storedRefund(metadata: Prisma.JsonValue | null | undefined, amount: number): VoucherRefund | null {
  const refundId = metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata.refundId : null;
  return typeof refundId === "string" ? { refundId, amount } : null;
}

/** The refund voucher already issued for a payment, if any: a payment refunded in full before partial refunds existed has one, keyed by the payment alone. */
async function issuedRefundOf(transactionId: string): Promise<VoucherRefund | null> {
  const voucher = await prisma.paymentVoucher.findFirst({
    where: { voucherType: "REFUND_VOUCHER", transactionId },
    orderBy: { createdAt: "desc" },
    select: { metadata: true, amount: true },
  });
  return voucher ? storedRefund(voucher.metadata, voucher.amount) : null;
}

/** A voucher's idempotency key: one per payment and type, and per refund for refund vouchers. */
export function voucherKey(voucherType: PaymentVoucherType, transactionId: string, refund: VoucherRefund | null = null) {
  return refund ? `${voucherType}:${transactionId}:${refund.refundId}` : `${voucherType}:${transactionId}`;
}

const VOUCHER_TITLES: Record<PaymentVoucherType, string> = {
  RECEIPT_VOUCHER: "payment receipt",
  REFUND_VOUCHER: "refund voucher",
  DAMAGE_RECEIPT: "damage receipt",
  PAYMENT_VOUCHER: "payment voucher",
};

function voucherBookingDetails(transaction: VoucherTransaction) {
  const reservation = transaction.reservation;
  if (reservation) {
    return {
      bookingId: reservation.bookingId,
      studioName: reservation.listing.title,
      date: reservation.startDate,
      startTime: reservation.startTime,
      endTime: reservation.endTime,
    };
  }
  const requested = (transaction.metadata || {}) as { startDate?: unknown; startTime?: unknown; endTime?: unknown };
  if (!transaction.listing || typeof requested.startDate !== "string") {
    throw new Error("Payment has no booking or requested slot to describe on the voucher");
  }
  return {
    bookingId: transaction.bookingId,
    studioName: transaction.listing.title,
    date: new Date(`${requested.startDate}T00:00:00+05:30`),
    startTime: typeof requested.startTime === "string" ? requested.startTime : null,
    endTime: typeof requested.endTime === "string" ? requested.endTime : null,
  };
}

function formatBookingTime(startTime?: string | null, endTime?: string | null) {
  return [startTime, endTime].filter(Boolean).join(" - ");
}

function formatInr(value: number) {
  return `Rs. ${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

async function allocateVoucherNumber(tx: TxClient, params: {
  voucherType: PaymentVoucherType;
  financialYear: string;
}) {
  const series = seriesFor(params.voucherType);
  const scopeKey = `${params.financialYear}:${series}:GLOBAL`;
  const record = await tx.paymentVoucherSequence.upsert({
    where: { scopeKey },
    create: {
      scopeKey,
      financialYear: params.financialYear,
      series,
      nextNumber: 2,
    },
    update: {
      nextNumber: { increment: 1 },
    },
  });
  const sequence = record.nextNumber - 1;

  return {
    sequence,
    documentNumber: formatDocumentNumber(series, params.financialYear, sequence),
  };
}

async function createVoucherWithIdempotency(params: {
  idempotencyKey: string;
  create: (tx: TxClient) => Promise<PaymentVoucher>;
}) {
  const existing = await prisma.paymentVoucher.findUnique({
    where: { idempotencyKey: params.idempotencyKey },
  });
  if (existing) return existing;

  return withTransientRetry(async () => {
    try {
      return await prisma.$transaction(async (tx) => {
        const already = await tx.paymentVoucher.findUnique({
          where: { idempotencyKey: params.idempotencyKey },
        });
        if (already) return already;

        await tx.paymentVoucherIdempotencyLock.create({
          data: { idempotencyKey: params.idempotencyKey },
        });

        return await params.create(tx);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const locked = await prisma.paymentVoucher.findUnique({
          where: { idempotencyKey: params.idempotencyKey },
        });
        if (locked) return locked;
      }
      throw error;
    }
  });
}

function buildAttachment(voucher: PaymentVoucher, buffer: Buffer): AttachmentInput {
  return {
    filename: `${voucher.voucherNumber}.pdf`,
    content: buffer.toString("base64"),
  };
}

async function downloadVoucherAttachment(voucher: PaymentVoucher): Promise<AttachmentInput | undefined> {
  if (!voucher.voucherUrl) return undefined;
  if (isE2eEffectDisabled("E2E_DISABLE_R2_UPLOAD")) return e2eAttachmentCache.get(voucher.id);

  try {
    const buffer = await readPrivateDocument(voucher.voucherUrl, 10_000_000);
    return buildAttachment(voucher, buffer);
  } catch (error) {
    console.error("[PaymentVoucherService] Voucher attachment download failed", error);
    return undefined;
  }
}

async function uploadVoucherPdf(params: { voucher: PaymentVoucher; pdfBuffer: Buffer }) {
  const key = [
    "users",
    params.voucher.userId,
    "billing",
    "vouchers",
    params.voucher.financialYear,
    params.voucher.voucherType,
    params.voucher.id,
    `${params.voucher.voucherNumber}.pdf`,
  ].join("/");

  if (isE2eEffectDisabled("E2E_DISABLE_R2_UPLOAD")) return toPrivateDocumentRef(key);
  return uploadPrivateDocument({ key, body: params.pdfBuffer, contentType: "application/pdf" });
}

async function auditVoucher(voucher: PaymentVoucher, action: string, metadata: Prisma.InputJsonObject = {}) {
  await prisma.auditLog.create({
    data: {
      userId: voucher.userId,
      action,
      resource: "PaymentVoucher",
      resourceId: voucher.id,
      metadata,
    },
  }).catch((error) => {
    console.error("[PaymentVoucherService] Audit log failed", error);
  });
}

async function renderAndStore(voucher: PaymentVoucher, pdfBuffer: Buffer): Promise<VoucherResult> {
  try {
    const voucherUrl = await uploadVoucherPdf({ voucher, pdfBuffer });
    const stored = await prisma.paymentVoucher.update({
      where: { id: voucher.id },
      data: {
        voucherUrl,
        generatedAt: voucher.generatedAt || new Date(),
        storedAt: new Date(),
        status: voucher.emailSkipped ? "STORED" : "EMAIL_PENDING",
      },
    });
    await auditVoucher(stored, "PAYMENT_VOUCHER_STORED", {
      voucherNumber: stored.voucherNumber,
      voucherType: stored.voucherType,
    });
    const attachment = buildAttachment(stored, pdfBuffer);
    if (isE2eEffectDisabled("E2E_DISABLE_R2_UPLOAD")) e2eAttachmentCache.set(stored.id, attachment);
    return { voucher: stored, attachment };
  } catch (error) {
    await prisma.paymentVoucher.update({
      where: { id: voucher.id },
      data: {
        status: "EMAIL_FAILED",
        emailError: error instanceof Error ? error.message : "Voucher PDF storage failed",
      },
    });
    throw error;
  }
}

function voucherEmailHtml(voucher: PaymentVoucher, recipientName?: string | null) {
  const title = VOUCHER_TITLES[voucher.voucherType];
  const link = voucher.voucherUrl
    ? `<p><a href="${escapeEmailHtml(`${getValidatedBaseUrl()}/api/documents/vouchers/${voucher.id}`)}" style="color:#111827;font-weight:600;">View PDF</a></p>`
    : "";
  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8" /><title>${voucher.voucherNumber}</title></head>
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
              <p>Your ContCave ${title} <strong>${voucher.voucherNumber}</strong> is attached for your records.</p>
              <p><strong>Amount:</strong> ${formatInr(voucher.amount)}</p>
              ${link}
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

export class PaymentVoucherService {
  static async ensureReceiptVoucherForTransaction(transactionIdInput: string): Promise<VoucherResult> {
    return await this.ensureVoucherForTransaction(transactionIdInput, "RECEIPT_VOUCHER");
  }

  static async sendReceiptForTransaction(transactionIdInput: string): Promise<PaymentVoucher> {
    const { voucher } = await this.ensureReceiptVoucherForTransaction(transactionIdInput);
    return await this.retryVoucherEmail(voucher.id);
  }

  /** Without `refund`, the payment's latest refund voucher (or, for an old full refund, its only one). */
  static async ensureRefundVoucherForTransaction(transactionIdInput: string, reason?: string | null, refund?: VoucherRefund): Promise<VoucherResult> {
    return await this.ensureVoucherForTransaction(transactionIdInput, "REFUND_VOUCHER", reason || undefined, refund);
  }

  /** A paid V2 damage charge gets a damage receipt (no GST) instead of a receipt voucher. */
  static async sendDamageReceiptForTransaction(transactionIdInput: string): Promise<PaymentVoucher> {
    const { voucher } = await this.ensureVoucherForTransaction(transactionIdInput, "DAMAGE_RECEIPT");
    return await this.retryVoucherEmail(voucher.id);
  }

  /** The payment voucher for a payout to a studio without GST, sent to its owner; null when the payout needs none, or its state has no ContCave GSTIN. */
  static async sendPayoutVoucherForTransaction(transactionIdInput: string): Promise<PaymentVoucher | null> {
    const voucher = await this.ensurePayoutVoucher(transactionIdInput);
    return voucher ? await this.retryVoucherEmail(voucher.id) : null;
  }

  /** Payouts to studios without GST whose payment voucher was never issued. */
  static async issueMissingPayoutVouchers(limit = 100) {
    const payouts = await prisma.transaction.findMany({
      where: {
        status: "SUCCESS",
        gstOwnedBy: "ARKANET",
        payoutSplitAt: { not: null },
        payoutAmountToOwner: { gt: 0 },
        reservation: { is: { invoiceFlow: "V2", listing: { is: { propertyStateCode: { in: REVERSE_CHARGE_STATE_CODES } } } } },
        OR: [{ purpose: { not: "ADDITIONAL_CHARGE" } }, { additionalCharge: { is: { type: "SERVICE" } } }],
        paymentVouchers: { none: { voucherType: "PAYMENT_VOUCHER" } },
      },
      select: { id: true },
      orderBy: { payoutSplitAt: "asc" },
      take: limit,
    });
    const results: Array<{ transactionId: string; ok: boolean; error?: string }> = [];
    for (const { id } of payouts) {
      try {
        await this.sendPayoutVoucherForTransaction(id);
        results.push({ transactionId: id, ok: true });
      } catch (error) {
        results.push({ transactionId: id, ok: false, error: error instanceof Error ? error.message : String(error) });
      }
    }
    return results;
  }

  private static async ensurePayoutVoucher(transactionIdInput: string): Promise<PaymentVoucher | null> {
    const transactionId = assertObjectId(transactionIdInput, "transactionId");
    const idempotencyKey = voucherKey("PAYMENT_VOUCHER", transactionId);
    const existing = await prisma.paymentVoucher.findUnique({ where: { idempotencyKey } });
    if (existing?.voucherUrl && existing.storedAt) return existing;

    const transaction = await prisma.transaction.findUnique({ where: { id: transactionId }, include: voucherTransactionInclude });
    if (!transaction) throw new Error("Transaction not found");
    const payout = reverseChargePayoutOf(transaction);
    const listing = transaction.listing;
    if (!payout || !listing?.user) return null;
    const stateCode = assertPropertyStateCode(listing.propertyStateCode);
    const contcaveGstin = contcaveGstinIn(stateCode);
    if (!contcaveGstin) return null;

    const owner = listing.user;
    const contcave = contcaveDocumentSeller();
    const supplier = unregisteredSupplier(owner, decryptOwnerGstProfile(owner.paymentDetails), listing.locationValue);
    const gst = reverseChargeContext(supplier, stateCode);
    const tax = exclusiveTaxBreakup(payout.share, isIntraState(gst.taxHead));
    const booking = voucherBookingDetails(transaction);
    const financialYear = getFinancialYear(payout.paidAt);

    const voucher = await createVoucherWithIdempotency({
      idempotencyKey,
      create: async (tx) => {
        const allocated = await allocateDocumentNumber(tx, { kind: "PAYMENT_VOUCHER", seller: contcave, financialYear });
        return await tx.paymentVoucher.create({
          data: {
            ...storedVoucherTax({ gst, tax }),
            voucherNumber: allocated.documentNumber,
            userId: owner.id,
            reservationId: transaction.reservationId,
            transactionId: transaction.id,
            amount: payout.share,
            voucherUrl: "",
            voucherType: "PAYMENT_VOUCHER",
            financialYear,
            issuedAt: payout.paidAt,
            generatedAt: new Date(),
            sequence: allocated.sequence,
            idempotencyKey,
            status: "GENERATED",
            metadata: { bookingId: booking.bookingId, reference: payout.reference },
          },
        });
      },
    });
    await auditVoucher(voucher, "PAYMENT_VOUCHER_GENERATED", { voucherNumber: voucher.voucherNumber, voucherType: voucher.voucherType });
    const pdf = await generateInvoicePDFBlob(payoutVoucherPdfData({
      voucherNumber: voucher.voucherNumber,
      payout,
      supplier,
      contcave: { ...contcave.party, gstin: contcaveGstin },
      gst: gst.pdf,
      tax,
      bookingId: booking.bookingId,
      studioName: booking.studioName,
      bookingDate: booking.date,
      durationLabel: formatBookingTime(booking.startTime, booking.endTime),
    }));
    return (await renderAndStore(voucher, Buffer.from(await pdf.arrayBuffer()))).voucher;
  }

  private static async ensureVoucherForTransaction(
    transactionIdInput: string,
    voucherType: PaymentVoucherType,
    reason?: string,
    refundInput?: VoucherRefund
  ): Promise<VoucherResult> {
    const transactionId = assertObjectId(transactionIdInput, "transactionId");
    const refund = voucherType === "REFUND_VOUCHER" ? refundInput ?? await issuedRefundOf(transactionId) : null;
    const idempotencyKey = voucherKey(voucherType, transactionId, refund);
    const existing = await prisma.paymentVoucher.findUnique({ where: { idempotencyKey } });
    if (existing?.voucherUrl && existing.storedAt) {
      return { voucher: existing, attachment: await downloadVoucherAttachment(existing) };
    }

    const transaction = await prisma.transaction.findUnique({
      where: { id: transactionId },
      include: voucherTransactionInclude,
    });

    if (!transaction) throw new Error("Transaction not found");
    const booking = voucherBookingDetails(transaction);
    if (voucherType !== "REFUND_VOUCHER" && transaction.status !== "SUCCESS" && transaction.status !== "REFUNDED") {
      throw new Error("Cannot create a receipt voucher for a payment that was never received");
    }
    const refunded = refund ? (transaction.refundedAmount ?? 0) + 0.005 >= refund.amount : transaction.status === "REFUNDED";
    if (voucherType === "REFUND_VOUCHER" && !refunded) {
      throw new Error("Cannot create a refund voucher before the transaction is refunded");
    }

    const amount = refund?.amount ?? transaction.amount;
    const issuedAt = new Date();
    const financialYear = getFinancialYear(issuedAt);
    const linkedVoucher = voucherType === "REFUND_VOUCHER"
      ? await prisma.paymentVoucher.findFirst({
        where: { voucherType: "RECEIPT_VOUCHER", transactionId },
        orderBy: { createdAt: "desc" },
      })
      : null;

    const damageSeller = voucherType === "DAMAGE_RECEIPT" ? await damageReceiptSeller(transaction) : null;
    const v2 = damageSeller ? null : await v2VoucherContext(transaction, amount, linkedVoucher);
    const seriesSeller = damageSeller ?? v2?.seller;

    const voucher = await createVoucherWithIdempotency({
      idempotencyKey,
      create: async (tx) => {
        const allocated = seriesSeller
          ? await allocateDocumentNumber(tx, { kind: voucherType, seller: seriesSeller, financialYear })
          : await allocateVoucherNumber(tx, { voucherType, financialYear });

        return await tx.paymentVoucher.create({
          data: {
            ...(v2 ? storedVoucherTax(v2) : damageSeller ? damageReceiptSellerFields(damageSeller) : {}),
            voucherNumber: allocated.documentNumber,
            userId: transaction.userId,
            reservationId: transaction.reservationId,
            transactionId: transaction.id,
            linkedVoucherId: linkedVoucher?.id || null,
            amount,
            voucherUrl: "",
            voucherType,
            financialYear,
            issuedAt,
            generatedAt: issuedAt,
            sequence: allocated.sequence,
            idempotencyKey,
            status: "GENERATED",
            emailSkipped: refund?.emailSkipped ?? false,
            metadata: {
              bookingId: booking.bookingId,
              cfOrderId: transaction.cfOrderId,
              cfPaymentId: transaction.cfPaymentId,
              reason: reason || transaction.description || null,
              refundId: refund?.refundId ?? null,
            } as Prisma.InputJsonObject,
          },
        });
      },
    });

    const voucherPdf = {
      voucherNumber: voucher.voucherNumber,
      voucherType,
      issuedAt: voucher.issuedAt ?? issuedAt,
      bookingId: booking.bookingId,
      customerName: transaction.user.name || deliverableEmail(transaction.user.email) || "Customer",
      studioName: booking.studioName,
      bookingDate: booking.date,
      bookingTime: formatBookingTime(booking.startTime, booking.endTime),
      paymentRef: transaction.cfPaymentId || transaction.cfOrderId || transaction.cfTxnRef || transaction.id,
      amount,
      note: reason,
    } satisfies VoucherPdfData;

    await auditVoucher(voucher, "PAYMENT_VOUCHER_GENERATED", {
      voucherNumber: voucher.voucherNumber,
      voucherType,
    });
    const pdfBuffer = damageSeller
      ? await renderDamageReceipt(voucherPdf, damageSeller, transaction)
      : v2
      ? await renderV2Voucher(voucherPdf, v2, transaction, linkedVoucher?.voucherNumber)
      : await generateVoucherPDFBuffer(voucherPdf);
    return await renderAndStore(voucher, pdfBuffer);
  }

  static async markEmailSent(voucherIdInput: string): Promise<PaymentVoucher> {
    const voucherId = assertObjectId(voucherIdInput, "voucherId");
    const voucher = await prisma.paymentVoucher.update({
      where: { id: voucherId },
      data: { status: "EMAIL_SENT", emailSentAt: new Date(), emailError: null },
    });
    await auditVoucher(voucher, "PAYMENT_VOUCHER_EMAIL_SENT", { voucherNumber: voucher.voucherNumber });
    return voucher;
  }

  static async markEmailFailed(voucherIdInput: string, error: unknown): Promise<PaymentVoucher> {
    const voucherId = assertObjectId(voucherIdInput, "voucherId");
    const message = error instanceof Error ? error.message : "Receipt/refund email failed";
    const voucher = await prisma.paymentVoucher.update({
      where: { id: voucherId },
      data: {
        status: "EMAIL_FAILED",
        emailError: message.slice(0, 500),
        retryCount: { increment: 1 },
      },
    });
    await auditVoucher(voucher, "PAYMENT_VOUCHER_EMAIL_FAILED", {
      voucherNumber: voucher.voucherNumber,
      error: message.slice(0, 300),
    });
    return voucher;
  }

  static async retryPendingVoucherEmails(limit = 100) {
    const retryCutoff = new Date(Date.now() - 5 * 60 * 1000);
    const vouchers = await prisma.paymentVoucher.findMany({
      where: {
        voucherUrl: { not: "" },
        OR: [{ emailSentAt: null }, { emailSentAt: { isSet: false } }],
        AND: [{
          OR: [
            { status: "EMAIL_FAILED" },
            { status: { in: ["EMAIL_PENDING", "RETRYING"] }, updatedAt: { lte: retryCutoff } },
          ],
        }],
        retryCount: { lt: MAX_RETRY_COUNT },
      },
      select: { id: true },
      take: limit,
      orderBy: { updatedAt: "asc" },
    });

    const results: Array<{ voucherId: string; ok: boolean; error?: string }> = [];
    for (const voucher of vouchers) {
      try {
        await this.retryVoucherEmail(voucher.id);
        results.push({ voucherId: voucher.id, ok: true });
      } catch (error) {
        results.push({ voucherId: voucher.id, ok: false, error: error instanceof Error ? error.message : String(error) });
      }
    }
    return results;
  }

  static async retryVoucherEmail(voucherIdInput: string): Promise<PaymentVoucher> {
    const voucherId = assertObjectId(voucherIdInput, "voucherId");
    const voucher = await prisma.paymentVoucher.findUnique({
      where: { id: voucherId },
      include: { user: true },
    });
    if (!voucher) throw new Error("Voucher not found");
    if (voucher.emailSentAt) return voucher;
    if (voucher.retryCount >= MAX_RETRY_COUNT) throw new Error("Receipt/refund email retry limit reached");
    if (!voucher.voucherUrl) {
      if (!voucher.transactionId) throw new Error("Receipt/refund PDF is not stored and cannot be regenerated");
      if (voucher.voucherType === "PAYMENT_VOUCHER") await this.ensurePayoutVoucher(voucher.transactionId);
      else await this.ensureVoucherForTransaction(voucher.transactionId, voucher.voucherType, undefined, storedRefund(voucher.metadata, voucher.amount) ?? undefined);
      if (voucher.emailSkipped) return await prisma.paymentVoucher.findUniqueOrThrow({ where: { id: voucher.id } });
      return await this.retryVoucherEmail(voucher.id);
    }
    if (!deliverableEmail(voucher.user.email)) {
      return await prisma.paymentVoucher.update({
        where: { id: voucher.id },
        data: { status: "DELIVERY_BLOCKED", emailError: "Recipient email is missing" },
      });
    }

    const claim = await prisma.paymentVoucher.updateMany({
      where: {
        id: voucher.id,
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
      const latest = await prisma.paymentVoucher.findUnique({ where: { id: voucher.id } });
      if (latest?.emailSentAt) return latest;
      throw new Error("Receipt/refund email delivery is already in progress");
    }

    if (isE2eEffectDisabled("E2E_DISABLE_EMAIL_SEND")) {
      return await this.markEmailSent(voucher.id);
    }

    try {
      const attachment = await downloadVoucherAttachment(voucher);
      if (!attachment) throw new Error("Receipt/refund attachment unavailable");
      await sendEmail({
        toEmail: voucher.user.email as string,
        toName: voucher.user.name || "",
        subject: `Your ContCave ${VOUCHER_TITLES[voucher.voucherType]} ${voucher.voucherNumber}`,
        html: voucherEmailHtml(voucher, voucher.user.name),
        attachments: [attachment],
      });
      return await this.markEmailSent(voucher.id);
    } catch (error) {
      await this.markEmailFailed(voucher.id, error);
      throw error;
    }
  }
}
