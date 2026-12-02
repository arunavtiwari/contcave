import { z } from "zod";

import { isValidGstStateCode } from "@/constants/gstStateCodes";
import { gstinStateCode } from "@/lib/booking/invoiceRecipient";
import { GSTIN_PROBLEM_MESSAGES, gstinProblem } from "@/lib/invoice/gstin";

export const gstStateCodeSchema = (message = "Select your state") => z.string().trim().refine(isValidGstStateCode, message);

/** Adds why a GSTIN fails the format, state code or check digit test (plan section 10), prefixed with whose GSTIN it is. */
export function addGstinIssue(value: string | null | undefined, ctx: z.RefinementCtx, label?: string) {
  const problem = gstinProblem(value);
  if (problem) ctx.addIssue({ code: "custom", message: label ? `${label} ${GSTIN_PROBLEM_MESSAGES[problem]}` : GSTIN_PROBLEM_MESSAGES[problem] });
}

export const billingSchema = z.object({
  companyName: z.string().min(2, "Company name is required").max(200),
  gstin: z.string().trim().toUpperCase().superRefine((value, ctx) => addGstinIssue(value, ctx)),
  billingAddress: z.string().min(10, "Address too short (min 10 chars)").max(500),
  stateCode: gstStateCodeSchema(),
  isDefault: z.boolean().default(false),
});

export const GSTIN_STATE_MISMATCH = "The state must match the first two digits of the GSTIN";

export function gstinMatchesState(value: { gstin: string; stateCode: string }) {
  return gstinStateCode(value.gstin) === value.stateCode;
}

const stateMatchesGstin = { path: ["stateCode"], message: GSTIN_STATE_MISMATCH };

export const billingProfileSchema = billingSchema.refine(gstinMatchesState, stateMatchesGstin);

export const businessBillingSchema = billingSchema
  .pick({ companyName: true, gstin: true, billingAddress: true, stateCode: true })
  .refine(gstinMatchesState, stateMatchesGstin);
