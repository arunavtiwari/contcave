import { z } from "zod";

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
