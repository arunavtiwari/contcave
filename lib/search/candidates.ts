import "server-only";

import { unstable_cache } from "next/cache";

import { coarseLatLng } from "@/lib/geo";
import { STUDIOS_TAG } from "@/lib/listing/cacheTags";
import { ListingService } from "@/lib/listing/service";
import { SEARCH_CONFIG } from "@/lib/search/config";

type CandidateParams = Parameters<typeof ListingService.getSearchCandidates>[0];

const cachedCandidates = unstable_cache(
    (params: CandidateParams) => ListingService.getSearchCandidates(params),
    ["search-candidates-v1"],
    { revalidate: SEARCH_CONFIG.studioCacheSeconds, tags: [STUDIOS_TAG] },
);

export const getSearchCandidates = ({ origin, ...params }: CandidateParams) =>
    cachedCandidates({ ...params, origin: origin && coarseLatLng(origin) });
