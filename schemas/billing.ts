import { z } from "zod";

import { isValidGstStateCode } from "@/constants/gstStateCodes";
import { gstinStateCode } from "@/lib/booking/invoiceRecipient";

export const gstStateCodeSchema = (message = "Select your state") => z.string().trim().refine(isValidGstStateCode, message);

export const billingSchema = z.object({
  companyName: z.string().min(2, "Company name is required").max(200),
  gstin: z.string().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, "Invalid GSTIN format"),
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
