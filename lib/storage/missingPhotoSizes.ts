import "server-only";

import { HeadObjectCommand } from "@aws-sdk/client-s3";
import type { PrismaClient } from "@prisma/client";

import { UserFacingError } from "@/lib/errors";
import { collectListingMediaRefs } from "@/lib/listing/media";
import prisma from "@/lib/prismadb";
import { createPhotoSizes } from "@/lib/storage/createPhotoSizes";
import { publicMediaKey } from "@/lib/storage/mediaCleanup";
import { allPhotoSizesOf, isResizablePhoto } from "@/lib/storage/photoSizes";
import { r2 } from "@/lib/storage/r2";

const LOOKBACK_MS = 2 * 24 * 60 * 60_000;
const MAX_PHOTOS_PER_RUN = 25;
const CHECKS_AT_ONCE = 10;

/** Photos that studios and profiles show, optionally only from records changed since a date. Editing a set doesn't mark its studio as changed. */
export async function shownPhotoKeys(db: Pick<PrismaClient, "listing" | "user">, changedSince?: Date): Promise<string[]> {
    const changed = changedSince && { updatedAt: { gte: changedSince } };
    const [listings, users] = await Promise.all([
        db.listing.findMany({ where: changed && { OR: [changed, { sets: { some: changed } }] }, select: { imageSrc: true, addons: true, equipment: true, sets: { select: { images: true } } } }),
        db.user.findMany({ where: changed, select: { profileImage: true, image: true } }),
    ]);
    const refs = [
        ...listings.flatMap((listing) => Array.from(collectListingMediaRefs(listing))),
        ...users.flatMap((user) => [user.profileImage, user.image]),
    ];
    const keys = refs.map(publicMediaKey).filter((key): key is string => key !== null && isResizablePhoto(key));
    return Array.from(new Set(keys));
}

async function isStored(key: string): Promise<boolean> {
    try {
        await r2.send(new HeadObjectCommand({ Bucket: process.env.CLOUDFLARE_R2_BUCKET_NAME, Key: key }));
        return true;
    } catch (error) {
        const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (status === 404) return false;
        throw error;
    }
}

export async function hasAllPhotoSizes(key: string): Promise<boolean> {
    return (await Promise.all(allPhotoSizesOf(key).map(isStored))).every(Boolean);
}

type SizeResult = { id: string; status: "created" | "skipped" | "failed"; ok: boolean; error?: string };

/** Catches photos whose sizes were never made, such as after a closed tab or a stopped function. */
export async function createMissingPhotoSizes(now = new Date()): Promise<SizeResult[]> {
    const keys = await shownPhotoKeys(prisma, new Date(now.getTime() - LOOKBACK_MS));
    const missing: string[] = [];
    for (let index = 0; index < keys.length && missing.length < MAX_PHOTOS_PER_RUN; index += CHECKS_AT_ONCE) {
        const batch = keys.slice(index, index + CHECKS_AT_ONCE);
        const ready = await Promise.all(batch.map(hasAllPhotoSizes));
        missing.push(...batch.filter((_, position) => !ready[position]));
    }

    const results: SizeResult[] = [];
    for (const id of missing.slice(0, MAX_PHOTOS_PER_RUN)) {
        try {
            await createPhotoSizes(id);
            results.push({ id, status: "created", ok: true });
        } catch (error) {
            if (error instanceof UserFacingError) {
                results.push({ id, status: "skipped", ok: true });
                continue;
            }
            console.error("[PhotoSizes] Missing sizes could not be created", { photoKey: id, error });
            results.push({ id, status: "failed", ok: false, error: error instanceof Error ? error.message : String(error) });
        }
    }
    return results;
}
