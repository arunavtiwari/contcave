import "server-only";

import { DeleteObjectsCommand } from "@aws-sdk/client-s3";

import { isObjectId } from "@/lib/db/objectId";
import { allPhotoSizesOf, isResizablePhoto } from "@/lib/storage/photoSizes";
import { getPrivateDocumentBucket, privateDocumentKey } from "@/lib/storage/privateDocuments";
import { isTrustedR2PublicUrl } from "@/lib/storage/publicUrl";
import { r2 } from "@/lib/storage/r2";

const MAX_KEYS_PER_REQUEST = 1_000;
const MAX_ATTEMPTS = 3;

const STATUTORY_DOCUMENT_KEY = /^users\/[^/]+\/(?:billing|invoices)\//i;

export type MediaDeletionOutcome = { deleted: number; failed: number };

export function publicMediaKey(value: unknown): string | null {
    if (typeof value !== "string" || !isTrustedR2PublicUrl(value)) return null;
    try {
        const key = decodeURIComponent(new URL(value).pathname.replace(/^\/+/, ""));
        return key || null;
    } catch {
        return null;
    }
}

function privateMediaKey(value: unknown): string | null {
    if (typeof value !== "string") return null;
    try {
        return privateDocumentKey(value);
    } catch {
        return null;
    }
}

export function storageKeyForRef(value: unknown): { key: string; access: "public" | "private" } | null {
    const privateKey = privateMediaKey(value);
    if (privateKey) return { key: privateKey, access: "private" };
    const publicKey = publicMediaKey(value);
    if (publicKey) return { key: publicKey, access: "public" };
    return null;
}

function isOwnedKey(key: string, ownerIds: Iterable<string>, sourceId?: string): boolean {
    if (Array.from(ownerIds).some((ownerId) => ownerId && key.startsWith(`users/${ownerId}/`))) return true;
    return Boolean(sourceId && isObjectId(sourceId) && key.includes(`/listings/${sourceId}/`));
}

export function isOwnedMediaRef(ref: unknown, ownerId: string, sourceId?: string): boolean {
    const resolved = storageKeyForRef(ref);
    return resolved !== null && !STATUTORY_DOCUMENT_KEY.test(resolved.key) && isOwnedKey(resolved.key, [ownerId], sourceId);
}

export function ownedPhotoKey(url: string, ownerId: string): string | null {
    const key = publicMediaKey(url);
    return key && isResizablePhoto(key) && isOwnedKey(key, [ownerId]) ? key : null;
}

function withPhotoSizes(keys: Iterable<string>): string[] {
    return Array.from(keys).flatMap((key) => (isResizablePhoto(key) ? [key, ...allPhotoSizesOf(key)] : [key]));
}

function resolvePrivateBucket(): string | undefined {
    try {
        return getPrivateDocumentBucket();
    } catch {
        return undefined;
    }
}

async function deleteKeys(bucket: string | undefined, keys: string[], access: "public" | "private"): Promise<MediaDeletionOutcome> {
    if (!bucket || keys.length === 0) return { deleted: 0, failed: 0 };

    let deleted = 0;
    let failed = 0;
    for (let index = 0; index < keys.length; index += MAX_KEYS_PER_REQUEST) {
        const chunk = keys.slice(index, index + MAX_KEYS_PER_REQUEST);
        const command = new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true },
        });

        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
            try {
                const { Errors: rejected = [] } = await r2.send(command);
                deleted += chunk.length - rejected.length;
                failed += rejected.length;
                if (rejected.length > 0) {
                    console.error(`[MediaCleanup] Storage refused to delete ${access} objects`, {
                        count: rejected.length,
                        codes: Array.from(new Set(rejected.map((item) => item.Code))),
                    });
                }
                break;
            } catch (error) {
                if (attempt === MAX_ATTEMPTS) {
                    failed += chunk.length;
                    console.error(`[MediaCleanup] Unable to delete ${access} objects after ${MAX_ATTEMPTS} attempts`, {
                        count: chunk.length,
                        error: error instanceof Error ? error.message : String(error),
                    });
                    break;
                }
                await new Promise((resolve) => setTimeout(resolve, attempt * 500));
            }
        }
    }
    return { deleted, failed };
}

export async function deleteStoredMedia(
    refs: Iterable<unknown>,
    ownerIds: Iterable<string>,
    sourceId?: string
): Promise<MediaDeletionOutcome> {
    try {
        const owners = Array.from(ownerIds);
        const keys = { public: new Set<string>(), private: new Set<string>() };

        for (const ref of refs) {
            const resolved = storageKeyForRef(ref);
            if (resolved && isOwnedKey(resolved.key, owners, sourceId)) keys[resolved.access].add(resolved.key);
        }

        const [publicOutcome, privateOutcome] = await Promise.all([
            deleteKeys(process.env.CLOUDFLARE_R2_BUCKET_NAME, withPhotoSizes(keys.public), "public"),
            deleteKeys(resolvePrivateBucket(), Array.from(keys.private), "private"),
        ]);
        return {
            deleted: publicOutcome.deleted + privateOutcome.deleted,
            failed: publicOutcome.failed + privateOutcome.failed,
        };
    } catch (error) {
        console.error("[MediaCleanup] Cleanup pass failed", error);
        return { deleted: 0, failed: 1 };
    }
}
