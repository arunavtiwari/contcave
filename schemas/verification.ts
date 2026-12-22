import { z } from "zod";

import { GST_SCHEMES, type GstScheme, gstSchemeProblem } from "@/lib/payout/gstScheme";

export const emailVerificationSchema = z.object({
  email: z.string().trim().email("Invalid email format").max(255, "Email is too long"),
});

export const emailVerificationCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit verification code"),
});

function refineGstBusinessDetails(
  data: { gstNumber?: string; gstScheme?: GstScheme; companyName?: string; companyAddress?: string },
  ctx: z.RefinementCtx
) {
  const hasGst = Boolean(data.gstNumber && data.gstNumber.trim().length > 0);
  if (hasGst) {
    const schemeProblem = gstSchemeProblem(data.gstScheme);
    if (schemeProblem) ctx.addIssue({ code: "custom", path: ["gstScheme"], message: schemeProblem });
    if (!data.companyName || data.companyName.trim().length < 2) {
      ctx.addIssue({
        code: "custom",
        path: ["companyName"],
        message: "Company name is required when GST is provided",
      });
    }
    if (!data.companyAddress || data.companyAddress.trim().length < 5) {
      ctx.addIssue({
        code: "custom",
        path: ["companyAddress"],
        message: "Registered business address is required when GST is provided",
      });
    }
  }
}


export const unifiedVerificationSchema = z.object({
  email: z.string().email("Invalid email"),
  phone: z.string().regex(/^\d{10}$/, "Enter a valid 10-digit mobile number"),
  accountHolderName: z.string().trim().min(2, "Account holder name is required").max(100, "Account holder name is too long"),
  accountNumber: z.string().trim().regex(/^\d{9,20}$/, "Account number must be 9 to 20 digits"),
  bankName: z.string().trim().min(2, "Bank name is required").max(100, "Bank name is too long"),
  ifscCode: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "Invalid IFSC Code format"),
  gstNumber: z.string().trim().toUpperCase().refine((val: string) => val === "" || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(val), "Invalid GSTIN format").optional(),
  gstScheme: z.enum(GST_SCHEMES).optional(),
  companyName: z.string().trim().max(150, "Company name is too long").optional(),
  companyAddress: z.string().trim().max(500, "Address is too long").optional(),
}).superRefine(refineGstBusinessDetails);

export type UnifiedVerificationValues = z.infer<typeof unifiedVerificationSchema>;

