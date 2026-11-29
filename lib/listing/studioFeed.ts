import "server-only";

import { cookies, headers } from "next/headers";

import getCurrentUser from "@/app/actions/getCurrentUser";
import { INDIAN_CITIES } from "@/hooks/useCities";
import { isLatLng, type LatLng, parsePlaceLabelParam } from "@/lib/geo";
import { getIpLocation, isBotRequest } from "@/lib/http/requestMeta";
import type { SearchParams } from "@/lib/pagination";
import { type StudioFeedFilters, studioFeedSearchParamsSchema } from "@/schemas/listing";

import type { BrowseLocation } from "./browseLocation";
import { type BrowseSort, DEFAULT_BROWSE_SORT } from "./browseSort";
import { getFeedPage } from "./feedCache";
import type { FeedSortContext } from "./feedQuery";
import { findRegion, nearestRegion, regionOfPoint } from "./regions";
import { parseSavedSearchLocation, parseSearchLocationCookie, SEARCH_LOCATION_COOKIE } from "./searchLocation";

export const feedFiltersOf = (searchParams: SearchParams) => studioFeedSearchParamsSchema.parse(searchParams);

export const placeLabelOf = (searchParams: SearchParams) =>
    typeof searchParams.place === "string" ? parsePlaceLabelParam(searchParams.place) : undefined;

export async function pickedBrowseLocation(
    filters: StudioFeedFilters,
    placeLabel?: string
): Promise<BrowseLocation | null> {
    if (filters.near) {
        return {
            label: placeLabel ?? "Selected area",
            placeId: null,
            lat: filters.near[0],
            lng: filters.near[1],
            region: regionOfPoint(filters.near)?.slug ?? null,
            source: "search",
        };
    }

    const [cookieStore, currentUser] = await Promise.all([cookies(), getCurrentUser().catch(() => null)]);
    return (
        parseSearchLocationCookie(cookieStore.get(SEARCH_LOCATION_COOKIE)?.value) ??
        parseSavedSearchLocation(currentUser?.searchLocation)
    );
}

async function resolveFeedSort(
    filters: StudioFeedFilters,
    placeLabel: string | undefined,
    order: BrowseSort
): Promise<FeedSortContext> {
    const picked = await pickedBrowseLocation(filters, placeLabel);
    if (picked) {
        const origin: LatLng = [picked.lat, picked.lng];
        return { region: findRegion(picked.region)?.slug ?? null, origin, order };
    }

    const headerList = await headers();
    const visitor = isBotRequest(headerList) ? null : getIpLocation(headerList);
    const region = visitor ? regionOfPoint(visitor.latlng) ?? nearestRegion(visitor.latlng) : null;
    return { region: region?.slug ?? null, origin: null, order };
}

export async function loadStudioFeed(
    filters: StudioFeedFilters,
    { page = 1, placeLabel, order = DEFAULT_BROWSE_SORT }: { page?: number; placeLabel?: string; order?: BrowseSort } = {}
) {
    const sort = await resolveFeedSort(filters, placeLabel, order);
    const appliedOrder = order === "distance" && !sort.origin ? DEFAULT_BROWSE_SORT : order;

    return {
        filters,
        order: appliedOrder,
        page: await getFeedPage({ filters, sort: { ...sort, order: appliedOrder }, page }),
        nearLabel: filters.near ? placeLabel : undefined,
    };
}

export async function loadStudiosNearCity(city: string, limit: number) {
    const centre = INDIAN_CITIES.find((entry) => entry.name.toLowerCase() === city.trim().toLowerCase())?.latlng;
    if (!isLatLng(centre)) return null;
    const page = await getFeedPage({
        filters: {},
        sort: { region: null, origin: centre, order: DEFAULT_BROWSE_SORT },
        size: limit,
    });
    return { city, items: page.items };
}
