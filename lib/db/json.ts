import type { Prisma } from "@prisma/client";

/** A stored JSON value as an object to spread new keys into; anything else (null, arrays, scalars) is treated as empty. */
export const metadataObject = (value: unknown): Prisma.JsonObject =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Prisma.JsonObject) : {};
