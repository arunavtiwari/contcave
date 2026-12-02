import { getFinancialYear, IST_OFFSET_MS } from "./financialYear";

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

const DAY_MS = 24 * 60 * 60 * 1000;
const istDayStart = (date: Date) => Math.floor((date.getTime() + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS;

type RecipientReversal = { issuedAt: Date | null; pendingRecipientReversal?: boolean | null; reversalRecordedAt?: Date | null };

/** A business recipient still has to reverse its input credit before this credit note reduces the supplier's GST. */
export const recipientReversalPending = (note: RecipientReversal) => Boolean(note.pendingRecipientReversal) && !note.reversalRecordedAt;

/** When the credit note reduces the supplier's GST (plan 15, correction 2): at issue, or once the recipient's reversal is recorded; null while pending. */
export function creditNoteTaxReductionDate(note: RecipientReversal): Date | null {
  if (!note.pendingRecipientReversal) return note.issuedAt;
  return note.reversalRecordedAt ?? null;
}

/** Why a recipient reversal can't be recorded on this credit note at `reversedAt`, or null when it can. */
export function recipientReversalProblem(note: RecipientReversal, reversedAt: Date, now = new Date()): string | null {
  if (!note.pendingRecipientReversal) return "This credit note doesn't wait for a recipient reversal";
  if (note.reversalRecordedAt) return "The recipient's reversal is already recorded";
  if (!Number.isFinite(reversedAt.getTime())) return "Enter the date the recipient reversed its input credit";
  if (note.issuedAt && reversedAt.getTime() < istDayStart(note.issuedAt)) return "The reversal can't be dated before the credit note";
  if (reversedAt.getTime() > now.getTime()) return "The reversal can't be dated in the future";
  return null;
}

export const RECIPIENT_REVERSAL_NOTE =
  "The recipient is a registered business and must reverse the input tax credit on this credit note; the supplier's GST is reduced only after that reversal (proviso to section 34(2) of the CGST Act).";
