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
  SELF_INVOICE: "RC",
  PAYMENT_VOUCHER: "PV",
};

/** Series for one seller and document kind: tax invoices keep today's `CC` / `ST<code>`; every other kind is its prefix plus the seller code. */
export function documentSeries(kind: DocumentSeriesKind, sellerCode: string) {
  if (kind === "TAX_INVOICE") return sellerCode === CONTCAVE_SELLER_CODE ? CONTCAVE_SELLER_CODE : `ST${sellerCode}`;
  return `${SERIES_PREFIX[kind]}${sellerCode}`;
}

/**
 * `{series}-{YYNN}-{sequence, at least 3 digits}`; Rule 46(b) allows at most 16 letters, digits and dashes.
 * A never-resetting counter that outgrows 16 characters drops the dashes one at a time (`STAB122627-10000`, then
 * `STAB122627100000`), so a six-character series reaches 999,999 documents while every shorter number keeps its form.
 */
export function formatDocumentNumber(series: string, financialYear: string, sequence: number) {
  if (!Number.isInteger(sequence) || sequence < 1) throw new Error(`Document sequence ${sequence} is invalid`);
  const year = financialYearShort(financialYear);
  const digits = String(sequence).padStart(3, "0");
  const documentNumber = [`${series}-${year}-${digits}`, `${series}${year}-${digits}`, `${series}${year}${digits}`]
    .find((candidate) => candidate.length <= MAX_DOCUMENT_NUMBER_LENGTH) ?? `${series}${year}${digits}`;
  if (documentNumber.length > MAX_DOCUMENT_NUMBER_LENGTH) {
    throw new Error(`Document number ${documentNumber} exceeds ${MAX_DOCUMENT_NUMBER_LENGTH} characters`);
  }
  if (!DOCUMENT_NUMBER_PATTERN.test(documentNumber)) {
    throw new Error(`Document number ${documentNumber} may only contain capital letters, digits and dashes`);
  }
  return documentNumber;
}
