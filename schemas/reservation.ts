import { z } from "zod";

import { REFUND_IDEMPOTENCY_KEY_PATTERN } from "@/lib/refund/records";
import { objectIdSchema } from "@/schemas/common";

export const updateReservationSchema = z.object({
    reservationId: objectIdSchema,
    status: z.enum(["CONFIRMED", "CANCELLED"]),
    rejectReason: z.string().trim().max(500).optional(),
});

export const reservationIdSchema = z.object({
    reservationId: objectIdSchema,
});

export const createExtensionRequestSchema = z.object({
    reservationId: objectIdSchema,
    durationMinutes: z.coerce.number().int().min(30).max(12 * 60).refine((value) => value % 30 === 0, "Duration must use 30-minute increments"),
    extraAmount: z.coerce.number().int().positive("Extension price must be greater than zero").max(10_000_000, "Extension price exceeds the maximum"),
});

const additionalChargeItemSchema = z.object({
    name: z.string().trim().min(1).max(80),
    qty: z.coerce.number().int().min(1).max(100),
    unitPrice: z.coerce.number().int().positive().max(10000000),
});

export const createAdditionalChargeSchema = z.object({
    reservationId: objectIdSchema,
    type: z.enum(["SERVICE", "DAMAGE"]),
    items: z.array(additionalChargeItemSchema).min(1).max(20),
    note: z.string().trim().max(500).optional(),
    proofDocumentRef: z.string().trim().max(1024).optional(),
}).refine((value) => value.type !== "DAMAGE" || Boolean(value.note?.trim()), {
    message: "Damage charges require a note",
    path: ["note"],
});

export const extensionRequestIdSchema = z.object({
    extensionRequestId: objectIdSchema,
});

export const additionalChargeIdSchema = z.object({
    additionalChargeId: objectIdSchema,
});

export const updateAdditionalChargeSchema = z.object({
    additionalChargeId: objectIdSchema,
    items: z.array(additionalChargeItemSchema).min(1).max(20),
    note: z.string().trim().max(500).optional(),
});

export const deleteReservationSchema = z.object({
    reservationId: objectIdSchema,
});

export const checkBookingSchema = z.object({
    listingId: objectIdSchema,
});


/** Rule 46(e): an unregistered customer's name and address once the booking reaches ₹50,000. */
export const invoiceRecipientSchema = z.object({
    customerName: z.string().trim().min(2, "Enter your full name.").max(100),
    customerAddress: z.string().trim().min(10, "Enter your full address.").max(500),
});

export const cancelBookingSchema = z.object({
    reservationId: objectIdSchema,
    kind: z.enum(["CUSTOMER", "STUDIO"]),
});

/** Offline payments are refunded outside Cashfree: staff record how the money went back and its reference. */
export const manualRefundFields = {
    manualRefundMode: z.string().trim().min(2, "Say how the money was returned").max(60).optional(),
    manualRefundReference: z.string().trim().max(120).optional(),
};

/** Admin cancellation: any party's cancellation, or a misrepresented studio with the rebooking cost to recover. */
export const adminCancelBookingSchema = z.object({
    reservationId: objectIdSchema,
    kind: z.enum(["CUSTOMER", "STUDIO", "MISREPRESENTATION"]),
    recoveryAmount: z.coerce.number().min(0).max(10_000_000).optional(),
    recoveryReason: z.string().trim().max(500).optional(),
    ...manualRefundFields,
}).refine((value) => !value.recoveryAmount || (value.kind === "MISREPRESENTATION" && (value.recoveryReason?.length ?? 0) >= 5), {
    message: "Describe the rebooking cost in a few words",
    path: ["recoveryReason"],
});

export const adminRefundBookingSchema = z.object({
    reservationId: objectIdSchema,
    amount: z.coerce.number().positive("Enter an amount").max(10_000_000),
    reason: z.string().trim().min(5, "Give a short reason").max(500),
    /** Generated once when the refund dialog opens, so a double submit refunds once. */
    idempotencyKey: z.string().regex(REFUND_IDEMPOTENCY_KEY_PATTERN, "Reopen the refund dialog and try again"),
    ...manualRefundFields,
});

/** The manual refund details from an admin form, when given. */
export const manualRefundFrom = (value: { manualRefundMode?: string; manualRefundReference?: string }) =>
    value.manualRefundMode ? { mode: value.manualRefundMode, reference: value.manualRefundReference || null } : undefined;
