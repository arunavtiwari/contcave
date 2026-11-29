import "server-only";

import { unstable_cache } from "next/cache";

import { STUDIOS_TAG } from "@/lib/listing/cacheTags";
import { ListingService } from "@/lib/listing/service";

const PUBLIC_LISTING_CACHE_SECONDS = 300;

export const getPublicListing = unstable_cache(
    (listingId: string) => ListingService.findById(listingId),
    ["public-listing-v1"],
    { revalidate: PUBLIC_LISTING_CACHE_SECONDS, tags: [STUDIOS_TAG] }
);
