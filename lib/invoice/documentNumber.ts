import type { DocumentSeriesKind } from "@prisma/client";

import { financialYearShort } from "./financialYear";

const MAX_DOCUMENT_NUMBER_LENGTH = 16;
export const CONTCAVE_SELLER_CODE = "CC";

const DOCUMENT_NUMBER_PATTERN = /^[A-Z0-9-]+$/;

const SERIES_PREFIX: Record<Exclude<DocumentSeriesKind, "TAX_INVOICE">, string> = {
  RECEIPT_VOUCHER: "RV",
  REFUND_VOUCHER: "RF",
  CREDIT_NOTE: "CN",
  SUPPLEMENTARY_INVOICE: "SI",
  DAMAGE_RECEIPT: "DR",
};

/** Series for one seller and document kind: tax invoices keep today's `CC` / `ST<code>`; every other kind is its prefix plus the seller code. */
export function documentSeries(kind: DocumentSeriesKind, sellerCode: string) {
  if (kind === "TAX_INVOICE") return sellerCode === CONTCAVE_SELLER_CODE ? CONTCAVE_SELLER_CODE : `ST${sellerCode}`;
  return `${SERIES_PREFIX[kind]}${sellerCode}`;
}

/** `{series}-{YYNN}-{sequence, at least 3 digits}`; Rule 46(b) allows at most 16 letters, digits and dashes. */
export function formatDocumentNumber(series: string, financialYear: string, sequence: number) {
  if (!Number.isInteger(sequence) || sequence < 1) throw new Error(`Document sequence ${sequence} is invalid`);
  const documentNumber = `${series}-${financialYearShort(financialYear)}-${String(sequence).padStart(3, "0")}`;
  if (documentNumber.length > MAX_DOCUMENT_NUMBER_LENGTH) {
    throw new Error(`Document number ${documentNumber} exceeds ${MAX_DOCUMENT_NUMBER_LENGTH} characters`);
  }
  if (!DOCUMENT_NUMBER_PATTERN.test(documentNumber)) {
    throw new Error(`Document number ${documentNumber} may only contain capital letters, digits and dashes`);
  }
  return documentNumber;
}
