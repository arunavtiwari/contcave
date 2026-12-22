import { z } from "zod";

import { isDateKey } from "@/lib/booking/dayAvailability";
import { requiresRecipientAddress } from "@/lib/booking/invoiceRecipient";
import { addGst } from "@/lib/pricing";
import { addGstinIssue, GSTIN_STATE_MISMATCH, gstStateCodeSchema } from "@/schemas/billing";

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

/** The agreed offline price is before GST; Rule 46(e) applies to the invoice total including it. */
export function offlineBookingNeedsRecipientAddress(data: { price: number; customerGst?: string | null }) {
  return Number.isFinite(data.price) && requiresRecipientAddress(addGst(data.price).total, Boolean(data.customerGst));
}

export const createAdminOfflineBookingSchema = z.object({
  // 1. Studio Details (Selected from platform)
  listingId: z.string().trim().min(1, "Please select a studio from the platform"),
  studioName: z.string().trim().optional().nullable(),
  studioEmail: z.string().trim().optional().nullable(),
  studioAddress: z.string().trim().optional().nullable(),
  studioGst: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .nullable()
    .superRefine((val, ctx) => {
      if (val) addGstinIssue(val, ctx, "Studio");
    }),

  // 2. Customer details, all optional. Without an email the receipt voucher is downloaded or shared
  // (the invoice comes when the booking ends); without a phone no WhatsApp is sent.
  customerName: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine((val) => !val || val.length >= 2, "Customer name must be at least 2 characters"),
  customerPhone: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine(
      (val) => !val || (val.replace(/\D/g, "").length >= 10 && val.length <= 15),
      "Phone number must be 10–15 digits"
    ),
  customerEmail: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine((val) => !val || z.string().email().safeParse(val).success, "Enter a valid email or leave it blank"),
  customerGst: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .nullable()
    .superRefine((val, ctx) => {
      if (val) addGstinIssue(val, ctx, "Customer");
    }),
  customerStateCode: gstStateCodeSchema("Select the customer's state"),
  customerAddress: z.string().trim().max(500).optional().nullable(),
  customerCompanyName: z.string().trim().optional().nullable(),
  customerBillingAddress: z.string().trim().optional().nullable(),

  // 3. Package / Booking Duration & Price
  bookingDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Booking date must be in YYYY-MM-DD format")
    .refine(isDateKey, "Please choose a valid booking date"),
  startTime: z.string().trim().min(1, "Start time is required"),
  endTime: z.string().trim().min(1, "End time is required"),
  bookingType: z.enum(["HOURLY", "PACKAGE"]),
  packageId: z.string().optional().nullable(),
  packageName: z.string().trim().optional().nullable(),
  setIds: z.array(z.string()),
  hoursBooked: z.number().min(0.5, "Duration must be at least 0.5 hours"),
  price: z.number().min(1, "Price must be at least ₹1"),

  // 4. Payment Terms / Payment Made via (Internal Info)
  paymentMadeVia: z.string().trim().min(1, "Payment method is required"),
  paymentTerms: z.string().trim().min(1, "Payment terms are required"),
  internalNotes: z.string().trim().optional().nullable(),

  // 5. Payout breakdown inputs
  commissionPercent: z
    .number({ error: "Enter a commission %" })
    .min(0, "Commission can't be negative")
    .max(100, "Commission can't exceed 100%"),
  nonGstModel: z.enum(["principal", "passthrough"]),
  customStudioPrice: z.number().min(0).optional().nullable(),
  studioPan: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .nullable()
    .refine((val) => !val || PAN_REGEX.test(val), "PAN must look like ABCDE1234F"),
  studioHasNoPan: z.boolean(),
}).refine((data) => !data.customerGst || data.customerGst.slice(0, 2) === data.customerStateCode, {
  path: ["customerStateCode"],
  message: GSTIN_STATE_MISMATCH,
}).superRefine((data, ctx) => {
  if (!offlineBookingNeedsRecipientAddress(data)) return;
  if ((data.customerName?.length ?? 0) < 2) ctx.addIssue({ code: "custom", path: ["customerName"], message: "Enter the customer's full name for the invoice" });
  if ((data.customerAddress?.length ?? 0) < 10) ctx.addIssue({ code: "custom", path: ["customerAddress"], message: "Enter the customer's full address for the invoice" });
}).refine((data) => Boolean(data.studioGst) || data.nonGstModel !== "passthrough", {
  // Pass-through (C) is a what-if in the calculator until the bill-of-supply invoice exists.
  path: ["nonGstModel"],
  message: "Pass-through bookings can't be recorded until the bill-of-supply invoice is built. Use principal (B).",
});

export type CreateAdminOfflineBookingInput = z.infer<typeof createAdminOfflineBookingSchema>;
