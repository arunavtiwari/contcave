import { gstStateLabel, isValidGstStateCode } from "@/constants/gstStateCodes";

export type GstinMismatchRow = {
    ownerId: string;
    ownerName: string;
    gstinState: string;
    listingId: string;
    studioName: string;
    studioState: string;
};

type OwnerStudios = {
    ownerId: string;
    ownerName: string;
    gstinStateCode: string | null;
    listings: Array<{ id: string; title: string; propertyStateCode: string | null }>;
};

/** The notice for owners whose GSTIN state code isn't stored yet and wasn't decrypted on this request, or null when every owner was checked. */
export function uncheckedOwnersNotice(unchecked: number): string | null {
    if (unchecked <= 0) return null;
    return `${unchecked} ${unchecked === 1 ? "owner" : "owners"} not yet checked; run the GSTIN state code backfill`;
}

/**
 * Plan 14: a GST studio whose GSTIN is from another state than the studio's address is invoiced with IGST and flagged
 * to admin. A studio without a state code is flagged too, since its place of supply can't be set. Read from the GSTIN's
 * public state code, so nothing is decrypted.
 */
export function gstinStateMismatches(owners: OwnerStudios[]): GstinMismatchRow[] {
    return owners.flatMap((owner) => {
        const gstinStateCode = owner.gstinStateCode;
        if (!gstinStateCode || !isValidGstStateCode(gstinStateCode)) return [];
        return owner.listings
            .filter((listing) => listing.propertyStateCode !== gstinStateCode)
            .map((listing) => ({
                ownerId: owner.ownerId,
                ownerName: owner.ownerName,
                gstinState: gstStateLabel(gstinStateCode),
                listingId: listing.id,
                studioName: listing.title,
                studioState: listing.propertyStateCode && isValidGstStateCode(listing.propertyStateCode) ? gstStateLabel(listing.propertyStateCode) : "Not set",
            }));
    });
}
