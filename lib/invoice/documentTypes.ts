import type { InvoiceDocumentType } from "@prisma/client";

export const CUSTOMER_INVOICE_TYPES: InvoiceDocumentType[] = ["CUSTOMER_STUDIO_TAX_INVOICE", "CUSTOMER_ARKANET_TAX_INVOICE"];

export function invoiceCoveredTransactionIds(invoice: { transactionId: string | null; transactionIds: string[] }): string[] {
  if (invoice.transactionIds.length > 0) return invoice.transactionIds;
  return invoice.transactionId ? [invoice.transactionId] : [];
}
