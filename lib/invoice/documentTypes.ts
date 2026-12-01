import type { InvoiceDocumentType, Prisma } from "@prisma/client";

/** Customer invoices: each covers the payments it bills, so a payment is invoiced once. */
export const CUSTOMER_INVOICE_TYPES: InvoiceDocumentType[] = ["CUSTOMER_STUDIO_TAX_INVOICE", "CUSTOMER_ARKANET_TAX_INVOICE", "SUPPLEMENTARY_INVOICE"];

/** Every invoice-type document a customer receives for a booking, credit notes included. */
export const CUSTOMER_DOCUMENT_TYPES: InvoiceDocumentType[] = [...CUSTOMER_INVOICE_TYPES, "CREDIT_NOTE"];

const legacyBooking = { OR: [{ invoiceFlow: "LEGACY" }, { invoiceFlow: null }, { invoiceFlow: { isSet: false } }] } satisfies Prisma.ReservationWhereInput;

/** Paid payments that go on the customer's tax invoice and the owner's monthly document. V2 damage charges never do: compensation for an actual loss is not a supply (plan section 6). */
export const invoiceableTransactionWhere = {
  status: "SUCCESS",
  OR: [
    { purpose: "BASE_BOOKING" },
    { purpose: "EXTENSION", extensionRequest: { is: { status: "PAID" } } },
    { purpose: "ADDITIONAL_CHARGE", additionalCharge: { is: { status: "PAID", type: "SERVICE" } } },
    { purpose: "ADDITIONAL_CHARGE", additionalCharge: { is: { status: "PAID", type: "DAMAGE" } }, reservation: { is: legacyBooking } },
  ],
} satisfies Prisma.TransactionWhereInput;

export function invoiceCoveredTransactionIds(invoice: { transactionId: string | null; transactionIds: string[] }): string[] {
  if (invoice.transactionIds.length > 0) return invoice.transactionIds;
  return invoice.transactionId ? [invoice.transactionId] : [];
}

export function paymentLineLabel(txn: { purpose: string; metadata: Prisma.JsonValue }) {
  if (txn.purpose === "EXTENSION") return "Session extension";
  if (txn.purpose === "ADDITIONAL_CHARGE") {
    return (txn.metadata as { type?: string } | null)?.type === "DAMAGE" ? "Damage charge" : "Additional services";
  }
  return "Studio booking";
}
