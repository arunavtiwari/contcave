import type { Prisma } from "@prisma/client";

export const NOT_ARCHIVED = {
    OR: [{ archivedAt: null }, { archivedAt: { isSet: false } }],
} satisfies Prisma.ListingWhereInput;
