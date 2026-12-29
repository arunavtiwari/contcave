import "server-only";

import { rawIdIn, rawRecords } from "@/lib/db/rawQuery";
import { readRawId } from "@/lib/listing/feedQuery";
import prisma from "@/lib/prismadb";
import { storageKeyForRef } from "@/lib/storage/mediaCleanup";

const DAMAGE_PROOF_PATH = /\/reservations\/([a-f\d]{24})\/damage-proof\//gi;
const LISTING_PATH = /\/listings\/([a-f\d]{24})\//gi;

const idsInPaths = (refs: string[], pattern: RegExp) =>
    Array.from(new Set(refs.flatMap((ref) => Array.from(ref.matchAll(pattern), (match) => match[1]))));

function isMentioned(ref: string, records: string): boolean {
    const key = storageKeyForRef(ref)?.key;
    return !key || [ref, key, encodeURI(key)].some((form) => records.includes(form));
}

/**
 * Which of these files any record still mentions. MongoDB doesn't enforce the schema, so this reads
 * whole raw records and looks for the file anywhere in them: a missing, renamed or oddly shaped field
 * can never make a used file look unused. Throws when it can't be sure, and callers then delete nothing.
 *
 * A listing can hold files uploaded by someone else (an admin editing a studio stores them under the
 * admin's folder), so it also checks every listing and booking named in the files' paths.
 */
export async function findRefsInUse(refs: string[], ownerId: string): Promise<Set<string>> {
    if (refs.length === 0) return new Set();
    const pathListingIds = idsInPaths(refs, LISTING_PATH);
    const anyRef = { $in: refs };

    const listings = rawRecords(await prisma.listing.findRaw({
        filter: { $or: [{ userId: rawIdIn([ownerId]) }, { _id: rawIdIn(pathListingIds) }, { imageSrc: anyRef }, { videoSrc: anyRef }] },
    }));
    const ownListingIds = listings.map((listing) => {
        const id = readRawId(listing as Parameters<typeof readRawId>[0]);
        if (!id) throw new Error("A listing without a readable id was found");
        return id;
    });
    const listingIds = rawIdIn(Array.from(new Set([...pathListingIds, ...ownListingIds])));

    const [owner, ...others] = (await Promise.all([
        prisma.user.findRaw({ filter: { _id: rawIdIn([ownerId]) } }),
        prisma.user.findRaw({ filter: { $or: [{ profileImage: anyRef }, { image: anyRef }] }, options: { projection: { profileImage: 1, image: 1 } } }),
        prisma.listingSet.findRaw({ filter: { $or: [{ listingId: listingIds }, { images: anyRef }] } }),
        prisma.listingDraft.findRaw({ filter: { $or: [{ _id: rawIdIn([ownerId]) }, { listingId: rawIdIn(pathListingIds) }] } }),
        prisma.reservation.findRaw({
            filter: { listingId: rawIdIn(pathListingIds) },
            options: { projection: { selectedAddons: 1, pricingSnapshot: 1, billingSnapshot: 1 } },
        }),
        prisma.additionalCharge.findRaw({ filter: { reservationId: rawIdIn(idsInPaths(refs, DAMAGE_PROOF_PATH)) } }),
    ])).map(rawRecords);
    if (owner.length === 0) throw new Error("The files' owner wasn't found");

    const records = JSON.stringify([listings, owner, others]);
    return new Set(refs.filter((ref) => isMentioned(ref, records)));
}
