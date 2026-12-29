import { z } from "zod";

import { objectIdSchema } from "@/schemas/common";
import { listingBaseSchema, persistedMediaUrlSchema } from "@/schemas/listing";

const MAX_DRAFT_CHARACTERS = 300_000;

/** Ownership documents, the signature and its consent are given again when the listing is created. */
const PRIVATE_FIELDS = new Set(["verifications", "agreementSignature", "terms"]);
const DRAFT_FIELDS = new Set(Object.keys(listingBaseSchema.shape).filter((field) => !PRIVATE_FIELDS.has(field)));

/** Unfinished work is allowed to be invalid: the full listing rules run when it's created. */
export const listingDraftSchema = z.object({
  listingId: objectIdSchema,
  step: z.string().min(1).max(40),
  uploads: z.array(persistedMediaUrlSchema).max(500),
  revision: z.number().int().min(0),
  editorId: objectIdSchema,
  values: z
    .record(z.string(), z.unknown())
    .transform((values) => Object.fromEntries(Object.entries(values).filter(([field]) => DRAFT_FIELDS.has(field))))
    .refine((values) => JSON.stringify(values).length <= MAX_DRAFT_CHARACTERS, "This draft is too large to save"),
});

export type ListingDraftInput = z.output<typeof listingDraftSchema>;
