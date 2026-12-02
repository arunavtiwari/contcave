import { z } from "zod";

import { GST_RATE } from "@/constants/gst";
import { inclusiveTaxBreakup } from "@/lib/invoice/inclusiveTaxBreakup";
import { roundMoney } from "@/lib/money";
import { manualRefundFields } from "@/schemas/reservation";

/** Plan 11.2: why a credit note is issued by hand. */
export const CREDIT_NOTE_REASONS = {
    goodwill: "Goodwill",
    serviceShortfall: "Service shortfall",
    pricingError: "Pricing error",
    other: "Other",
} as const;

export type CreditNoteReason = keyof typeof CREDIT_NOTE_REASONS;

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

export const manualCreditNoteSchema = z.object({
    invoiceId: objectId,
    taxableAmount: z.number().positive("Enter an amount above zero").max(10_000_000).multipleOf(0.01, "Use at most two decimals"),
    reason: z.enum(Object.keys(CREDIT_NOTE_REASONS) as [CreditNoteReason, ...CreditNoteReason[]]),
    details: z.string().trim().min(5, "Describe the reason in a few words").max(300),
    refund: z.boolean(),
    ...manualRefundFields,
    sendEmail: z.boolean(),
});

export const issueManualCreditNoteSchema = manualCreditNoteSchema.extend({ idempotencyKey: z.string().uuid() });

export type ManualCreditNoteInput = z.infer<typeof manualCreditNoteSchema>;

/**
 * The credit note's total for a taxable amount: GST at 18% on top, or none for a financial credit note. The split is the
 * inclusive breakup of that total, the same one the issued credit note stores, so the preview matches it to the paisa.
 */
export function manualCreditNoteAmounts(taxableAmount: number, options: { intraState: boolean; financial: boolean }) {
    const total = options.financial ? roundMoney(taxableAmount) : roundMoney(taxableAmount * (1 + GST_RATE));
    const tax = options.financial
        ? { taxableValue: total, cgstRate: 0, cgstAmount: 0, sgstRate: 0, sgstAmount: 0, igstRate: 0, igstAmount: 0, totalTax: 0 }
        : inclusiveTaxBreakup(total, options.intraState);
    return { total, tax };
}

export const creditNoteReasonText = (input: Pick<ManualCreditNoteInput, "reason" | "details">) =>
    `${CREDIT_NOTE_REASONS[input.reason]}: ${input.details.trim()}`;
