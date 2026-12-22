import { z } from "zod";

import { objectIdSchema } from "@/schemas/common";

export const createReviewSchema = z.object({
    listingId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid listing ID"),
    reservationId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid reservation ID"),
    rating: z.coerce.number().int().min(1).max(5),
    comment: z.string().trim().min(10, "Review must be at least 10 characters").max(2000),
});

export const whatsAppReviewSchema = z.object({
    listingId: objectIdSchema,
    guestName: z.string().trim().min(2, "Guest name is required").max(80),
    guestRole: z.string().trim().max(80).optional(),
    rating: z.number().min(1).max(5),
    comment: z.string().trim().min(10, "Comment must be at least 10 characters long").max(2000),
});

export const deleteReviewSchema = z.object({
    reviewId: objectIdSchema,
    listingId: objectIdSchema,
});

