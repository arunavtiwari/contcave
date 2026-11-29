import { AsyncLocalStorage } from "node:async_hooks";

import { revalidateTag } from "next/cache";

import { STUDIOS_TAG } from "@/lib/listing/cacheTags";

const STUDIO_MODELS: ReadonlySet<string> = new Set(["Listing", "ListingSet", "Package", "ListingBlock", "Review", "Amenities", "ListingSearchDoc"]);

const PUBLIC_USER_FIELDS: readonly string[] = [
    "name",
    "image",
    "profileImage",
    "role",
    "title",
    "description",
    "languages",
    "is_verified",
    "googleCalendarConnected",
];

const WRITE_OPERATIONS: ReadonlySet<string> = new Set([
    "create",
    "createMany",
    "createManyAndReturn",
    "update",
    "updateMany",
    "updateManyAndReturn",
    "upsert",
    "delete",
    "deleteMany",
]);

const USER_UPDATE_OPERATIONS: ReadonlySet<string> = new Set(["update", "updateMany", "updateManyAndReturn"]);
const USER_DELETE_OPERATIONS: ReadonlySet<string> = new Set(["delete", "deleteMany"]);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

const touchesPublicUserFields = (data: unknown) =>
    isRecord(data) && PUBLIC_USER_FIELDS.some((field) => data[field] !== undefined);

const changedNothing = (result: unknown) =>
    (Array.isArray(result) && result.length === 0) || (isRecord(result) && result.count === 0);

const isPublicUserWrite = (operation: string, args: unknown) => {
    if (USER_DELETE_OPERATIONS.has(operation)) return true;
    if (!isRecord(args)) return false;
    if (USER_UPDATE_OPERATIONS.has(operation)) return touchesPublicUserFields(args.data);
    if (operation === "upsert") return touchesPublicUserFields(args.update);
    return false;
};

const isStudioWrite = (model: string | undefined, operation: string, args: unknown) => {
    if (!model || !WRITE_OPERATIONS.has(operation)) return false;
    if (STUDIO_MODELS.has(model)) return true;
    return model === "User" && isPublicUserWrite(operation, args);
};

export const shouldInvalidateStudios = (model: string | undefined, operation: string, args: unknown, result: unknown) =>
    isStudioWrite(model, operation, args) && !changedNothing(result);

function invalidateStudioCaches(reason: string) {
    try {
        revalidateTag(STUDIOS_TAG, { expire: 0 });
    } catch (error) {
        console.warn(`[studio-cache] Not invalidated after ${reason}:`, error instanceof Error ? error.message : error);
    }
}

const transactionWrites = new AsyncLocalStorage<string[]>();

export function recordStudioWrite(reason: string) {
    const pending = transactionWrites.getStore();
    if (pending) pending.push(reason);
    else invalidateStudioCaches(reason);
}

export async function invalidateAfterCommit<T>(transaction: () => Promise<T>): Promise<T> {
    if (transactionWrites.getStore()) return transaction();
    const pending: string[] = [];
    const result = await transactionWrites.run(pending, transaction);
    if (pending.length > 0) invalidateStudioCaches(pending.join(", "));
    return result;
}
