import "server-only";

import type { Prisma } from "@prisma/client";

import { decryptOwnerGstProfile, ownerGstSelect } from "@/lib/payment-details";
import prisma from "@/lib/prismadb";

import { getAnnualReturnFiledAt } from "./annualReturn";
import { isFinancialCreditNote } from "./creditNote";
import { CUSTOMER_INVOICE_TYPES, invoiceCoveredTransactionIds } from "./documentTypes";
import { getFinancialYear } from "./financialYear";
import { isV2 } from "./flow";
import { assertLegacyGstin, contcaveDocumentSeller, type DocumentSeller, resolveDocumentSeller, studioDocumentSeller } from "./gstDocument";
import { sellerSnapshot } from "./sellerSnapshot";

export const creditNoteInvoiceInclude = {
  user: true,
  reservation: {
    include: {
      billingDetail: true,
      listing: { include: { user: { select: { name: true, phone: true, email: true, paymentDetails: { select: ownerGstSelect } } } } },
    },
  },
} satisfies Prisma.InvoiceInclude;

type CreditNoteInvoice = Prisma.InvoiceGetPayload<{ include: typeof creditNoteInvoiceInclude }>;

/**
 * Whose name a credit note against this invoice is in: the seller recorded on a V2 booking. Legacy bookings recorded
 * none, so it is ContCave or the studio, as the invoice says, with the studio's GST details from the credit note itself
 * once issued, else from the owner's profile, which legacy invoices also print.
 */
export async function creditNoteSeller(invoice: CreditNoteInvoice): Promise<DocumentSeller> {
  const { reservation } = invoice;
  if (!reservation) throw new Error("The invoice has no booking");
  const { user: owner, locationValue } = reservation.listing;
  if (isV2(reservation)) return await resolveDocumentSeller(reservation, owner, locationValue);
  if (invoice.issuerType !== "STUDIO") return contcaveDocumentSeller();
  const profile = sellerSnapshot("STUDIO", decryptOwnerGstProfile(owner.paymentDetails), owner.name);
  const gstin = assertLegacyGstin(invoice.sellerGstin ?? profile.sellerGstin, "Studio");
  return await studioDocumentSeller({
    gstin,
    legalName: invoice.sellerLegalName ?? profile.sellerLegalName,
    stateCode: gstin.slice(0, 2),
    address: profile.sellerAddress,
  }, owner, locationValue);
}

/** Whether a credit note issued at `issuedAt` is past the s.34(2) time limit, so it carries no GST. */
export async function isPastCreditNoteLimit(invoice: { issuedAt: Date | null; createdAt: Date }, seller: Pick<DocumentSeller, "type" | "gstin">, issuedAt: Date) {
  const invoiceDate = invoice.issuedAt ?? invoice.createdAt;
  const annualReturnFiledAt = seller.type === "STUDIO" ? await getAnnualReturnFiledAt(seller.gstin, getFinancialYear(invoiceDate)) : null;
  return isFinancialCreditNote(invoiceDate, issuedAt, annualReturnFiledAt);
}

/** Whether refunding any of these payments now needs a credit note that is past the time limit; staff are warned before they refund. */
export async function refundsPastCreditNoteLimit(reservationId: string, transactionIds: string[], now = new Date()) {
  const invoices = await prisma.invoice.findMany({ where: { reservationId, documentType: { in: CUSTOMER_INVOICE_TYPES } }, include: creditNoteInvoiceInclude });
  for (const invoice of invoices) {
    if (!invoiceCoveredTransactionIds(invoice).some((id) => transactionIds.includes(id))) continue;
    const seller = await creditNoteSeller(invoice).catch((error) => {
      console.error("[CreditNote] Seller unknown; checking the statutory deadline only", { invoiceId: invoice.id, error });
      return { type: "ARKANET" as const, gstin: "" };
    });
    if (await isPastCreditNoteLimit(invoice, seller, now)) return true;
  }
  return false;
}
