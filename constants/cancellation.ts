/** Kept from an otherwise full refund when the customer cancels a confirmed booking, GST included. Each booking keeps the rate it was made at. */
export const CANCELLATION_FEE_PERCENT = 2.3;

export const CANCELLATION_POLICY_SUMMARY =
    `Cancel within 24 hours of booking if it starts at least 48 hours later, or at least 72 hours before the start, and you get your money back less a ${CANCELLATION_FEE_PERCENT}% cancellation fee. Otherwise, cancel between 24 and 72 hours before for a 50% refund. Cancellations within 24 hours of the start are not refunded. Refunds reach your original payment method within 5–7 business days.` as const;
