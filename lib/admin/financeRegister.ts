import "server-only";

import type { InvoiceDocumentType, PaymentVoucherType, Prisma } from "@prisma/client";
import { formatInTimeZone } from "date-fns-tz";

import { ARKANET_VENTURES_GST } from "@/constants/gst";
import { GST_STATE_NAMES_BY_CODE } from "@/constants/gstStateCodes";
import { decryptOwnerGstProfile, ownerGstSelect } from "@/lib/payment-details";
import { hasValidGST } from "@/lib/payout/utils";
import prisma from "@/lib/prismadb";

export type RegisterPeriod = { start: Date; end: Date };

export type RegisterRow = {
  documentNumber: string;
  date: string;
  type: string;
  seller: string;
  sellerGstin: string;
  bookingId: string;
  party: string;
  partyGstin: string;
  placeOfSupply: string;
  taxableValue: number | "";
  cgst: number | "";
  sgst: number | "";
  igst: number | "";
  total: number;
};

const DOCUMENT_TYPE_LABELS: Record<InvoiceDocumentType | PaymentVoucherType, string> = {
  CUSTOMER_STUDIO_TAX_INVOICE: "Tax invoice (studio)",
  CUSTOMER_ARKANET_TAX_INVOICE: "Tax invoice (ContCave)",
  OWNER_MONTHLY_COMMISSION_INVOICE: "Commission invoice",
  OWNER_MONTHLY_BILL_OF_SUPPLY: "Bill of supply",
  SUPPLEMENTARY_INVOICE: "Supplementary invoice",
  CREDIT_NOTE: "Credit note",
  RECEIPT_VOUCHER: "Receipt voucher",
  REFUND_VOUCHER: "Refund voucher",
  DAMAGE_RECEIPT: "Damage receipt",
};

const OWNER_DOCUMENT_TYPES = new Set<InvoiceDocumentType>(["OWNER_MONTHLY_COMMISSION_INVOICE", "OWNER_MONTHLY_BILL_OF_SUPPLY"]);

/** Credit notes say when they carry no GST, or when the tax reduction waits for a business customer to reverse its credit (plan 15, correction 2). */
function invoiceTypeLabel(invoice: { documentType: InvoiceDocumentType; financialCreditNote: boolean | null; pendingRecipientReversal: boolean | null }) {
  if (invoice.financialCreditNote) return "Financial credit note (no GST)";
  if (invoice.pendingRecipientReversal) return "Credit note (recipient reversal pending)";
  return DOCUMENT_TYPE_LABELS[invoice.documentType];
}

const CONTCAVE = { name: ARKANET_VENTURES_GST.companyName, gstin: ARKANET_VENTURES_GST.gstin };

const ownerSelect = { id: true, name: true, paymentDetails: { select: ownerGstSelect } } satisfies Prisma.UserSelect;
const listingSelect = { title: true, propertyStateCode: true, user: { select: ownerSelect } } satisfies Prisma.ListingSelect;

type Owner = Prisma.UserGetPayload<{ select: typeof ownerSelect }>;

function istDate(value: Date | null) {
  return value ? formatInTimeZone(value, "Asia/Kolkata", "yyyy-MM-dd") : "";
}

function stateLabel(code: string | null | undefined) {
  return code && GST_STATE_NAMES_BY_CODE[code] ? `${GST_STATE_NAMES_BY_CODE[code]} (${code})` : "";
}

function customerGstin(reservation: { billingSnapshot: Prisma.JsonValue; billingDetail: { gstin: string } | null } | null) {
  const snapshot = reservation?.billingSnapshot as { gstin?: unknown } | null;
  return (typeof snapshot?.gstin === "string" ? snapshot.gstin : reservation?.billingDetail?.gstin) || "";
}

function ownerParty(owners: Map<string, Party>, owner: Owner): Party {
  const cached = owners.get(owner.id);
  if (cached) return cached;
  const details = decryptOwnerGstProfile(owner.paymentDetails);
  const party = {
    name: details?.companyName || owner.name || "Studio owner",
    gstin: hasValidGST(details) ? details?.gstin?.trim().toUpperCase() || "" : "",
  };
  owners.set(owner.id, party);
  return party;
}

type Party = { name: string; gstin: string };

function invoiceParties(
  invoice: { documentType: InvoiceDocumentType; sellerGstin: string | null; sellerLegalName: string | null },
  parties: { studio: () => Party; owner: () => Party; customer: Party }
): [Party, Party] {
  const { documentType } = invoice;
  if (invoice.sellerGstin && invoice.sellerLegalName && !OWNER_DOCUMENT_TYPES.has(documentType)) {
    return [{ name: invoice.sellerLegalName, gstin: invoice.sellerGstin }, parties.customer];
  }
  if (documentType === "CUSTOMER_STUDIO_TAX_INVOICE") return [parties.studio(), parties.customer];
  if (documentType === "CUSTOMER_ARKANET_TAX_INVOICE") return [CONTCAVE, parties.customer];
  if (documentType === "OWNER_MONTHLY_COMMISSION_INVOICE") return [CONTCAVE, parties.owner()];
  return [parties.owner(), CONTCAVE];
}

export async function financeDocumentRegister(period: RegisterPeriod): Promise<RegisterRow[]> {
  const issued = { issuedAt: { gte: period.start, lte: period.end } };
  const [invoices, vouchers] = await Promise.all([
    prisma.invoice.findMany({
      where: issued,
      orderBy: { issuedAt: "asc" },
      select: {
        invoiceNumber: true,
        issuedAt: true,
        documentType: true,
        taxableValue: true,
        amount: true,
        cgstAmount: true,
        sgstAmount: true,
        igstAmount: true,
        totalAmount: true,
        sellerGstin: true,
        sellerLegalName: true,
        placeOfSupplyStateCode: true,
        financialCreditNote: true,
        pendingRecipientReversal: true,
        user: { select: ownerSelect },
        reservation: {
          select: {
            bookingId: true,
            billingSnapshot: true,
            billingDetail: { select: { gstin: true } },
            user: { select: { name: true } },
            listing: { select: listingSelect },
          },
        },
      },
    }),
    prisma.paymentVoucher.findMany({
      where: issued,
      orderBy: { issuedAt: "asc" },
      select: {
        voucherNumber: true,
        issuedAt: true,
        voucherType: true,
        amount: true,
        user: { select: { name: true } },
        reservation: {
          select: { bookingId: true, billingSnapshot: true, billingDetail: { select: { gstin: true } }, listing: { select: listingSelect } },
        },
        transaction: { select: { bookingId: true, listing: { select: listingSelect } } },
      },
    }),
  ]);

  const owners = new Map<string, Party>();

  const invoiceRows = invoices.map((invoice): RegisterRow => {
    const listing = invoice.reservation?.listing;
    const customer = { name: invoice.reservation?.user.name || invoice.user.name || "Customer", gstin: customerGstin(invoice.reservation) };
    const [seller, party] = invoiceParties(invoice, {
      studio: () => (listing ? ownerParty(owners, listing.user) : { name: "Studio", gstin: "" }),
      owner: () => ownerParty(owners, invoice.user),
      customer,
    });
    return {
      documentNumber: invoice.invoiceNumber,
      date: istDate(invoice.issuedAt),
      type: invoiceTypeLabel(invoice),
      seller: seller.name,
      sellerGstin: seller.gstin,
      bookingId: invoice.reservation?.bookingId || "",
      party: party.name,
      partyGstin: party.gstin,
      placeOfSupply: stateLabel(invoice.placeOfSupplyStateCode ?? listing?.propertyStateCode),
      taxableValue: invoice.taxableValue ?? invoice.amount,
      cgst: invoice.cgstAmount ?? 0,
      sgst: invoice.sgstAmount ?? 0,
      igst: invoice.igstAmount ?? 0,
      total: invoice.totalAmount,
    };
  });

  const voucherRows = vouchers.map((voucher): RegisterRow => {
    const listing = voucher.reservation?.listing ?? voucher.transaction?.listing;
    return {
      documentNumber: voucher.voucherNumber,
      date: istDate(voucher.issuedAt),
      type: DOCUMENT_TYPE_LABELS[voucher.voucherType],
      seller: CONTCAVE.name,
      sellerGstin: CONTCAVE.gstin,
      bookingId: voucher.reservation?.bookingId || voucher.transaction?.bookingId || "",
      party: voucher.user.name || "Customer",
      partyGstin: customerGstin(voucher.reservation ?? null),
      placeOfSupply: stateLabel(listing?.propertyStateCode),
      taxableValue: "",
      cgst: "",
      sgst: "",
      igst: "",
      total: voucher.amount,
    };
  });

  return [...invoiceRows, ...voucherRows].sort((a, b) => a.date.localeCompare(b.date) || a.documentNumber.localeCompare(b.documentNumber));
}
