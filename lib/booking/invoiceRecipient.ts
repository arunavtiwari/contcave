/** Rule 46(e): unregistered customers' invoices need their name and address from this total. */
export const RECIPIENT_ADDRESS_THRESHOLD = 50_000;

export function requiresRecipientAddress(total: number, isBusiness: boolean) {
  return !isBusiness && total >= RECIPIENT_ADDRESS_THRESHOLD;
}

export const BUSINESS_INVOICES_BLOCKED_MESSAGE =
  "This studio can't issue business invoices yet. Book without a GSTIN or contact us.";

export function gstinStateCode(gstin: string) {
  return gstin.trim().slice(0, 2);
}
