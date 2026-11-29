import "server-only";

import { unstable_cache } from "next/cache";

import { coarseLatLng } from "@/lib/geo";
import { STUDIOS_TAG } from "@/lib/listing/cacheTags";
import { ListingService } from "@/lib/listing/service";

const FEED_CACHE_SECONDS = 300;

type FeedPageParams = Parameters<typeof ListingService.getListingFeedPage>[0];

const cachedFeedPage = unstable_cache(
    (params: FeedPageParams) => ListingService.getListingFeedPage(params),
    ["studio-feed-page-v2"],
    { revalidate: FEED_CACHE_SECONDS, tags: [STUDIOS_TAG] }
);

const coarseFeedParams = ({ filters, sort, ...rest }: FeedPageParams): FeedPageParams => ({
    ...rest,
    filters: filters.near ? { ...filters, near: coarseLatLng(filters.near) } : filters,
    sort: sort.origin ? { ...sort, origin: coarseLatLng(sort.origin) } : sort,
});

export const getFeedPage = (params: FeedPageParams) => {
    const coarse = coarseFeedParams(params);
    return coarse.filters.date ? ListingService.getListingFeedPage(coarse) : cachedFeedPage(coarse);
};
