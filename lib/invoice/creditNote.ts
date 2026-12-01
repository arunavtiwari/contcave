import { getFinancialYear } from "./financialYear";

const IST_OFFSET_MS = 330 * 60 * 1000;

/**
 * s.34(2) CGST Act: a credit note reduces the supplier's GST only if issued by 30 November after the end of the
 * invoice's financial year, or the supplier's annual return date if that is earlier (plan 15, correction 1).
 */
function creditNoteGstDeadline(invoiceDate: Date, annualReturnFiledAt?: Date | null): Date {
  const endYear = Number(getFinancialYear(invoiceDate).slice(0, 4)) + 1;
  const deadline = new Date(Date.UTC(endYear, 10, 30, 23, 59, 59, 999) - IST_OFFSET_MS);
  return annualReturnFiledAt && annualReturnFiledAt.getTime() < deadline.getTime() ? annualReturnFiledAt : deadline;
}

/** After the deadline the credit is a financial credit note: no GST, and the supplier's tax is unchanged. */
export function isFinancialCreditNote(invoiceDate: Date, issuedAt: Date, annualReturnFiledAt?: Date | null) {
  return issuedAt.getTime() > creditNoteGstDeadline(invoiceDate, annualReturnFiledAt).getTime();
}

export const FINANCIAL_CREDIT_NOTE_NOTE =
  "This is a financial credit note. It is issued after the time limit in section 34(2) of the CGST Act, so it carries no GST and does not reduce the GST charged on the original invoice.";

export const RECIPIENT_REVERSAL_NOTE =
  "The recipient is a registered business and must reverse the input tax credit on this credit note; the supplier's GST is reduced only after that reversal (proviso to section 34(2) of the CGST Act).";
