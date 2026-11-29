import "server-only";

import { hasLightsIncluded } from "@/lib/listing/equipment";
import { toStudioFeedItem } from "@/lib/listing/feedQuery";
import prisma from "@/lib/prismadb";
import type { StudioFeedItem } from "@/types/listing";

const CARD_SELECT = {
    id: true,
    slug: true,
    title: true,
    imageSrc: true,
    price: true,
    locationValue: true,
    category: true,
    venueTypes: true,
    status: true,
    hasSets: true,
    carpetArea: true,
    maximumPax: true,
    listingType: true,
    priceRangeMin: true,
    priceRangeMax: true,
    avgReviewRating: true,
    actualLocation: true,
    equipmentPolicy: true,
    equipment: true,
    detailsStatus: true,
} as const;

export async function loadStudioCards(ids: string[]): Promise<StudioFeedItem[]> {
    if (ids.length === 0) return [];
    const rows = await prisma.listing.findMany({ where: { id: { in: ids } }, select: CARD_SELECT });
    const byId = new Map(rows.map((row) => [row.id, { ...toStudioFeedItem(row), lightsIncluded: hasLightsIncluded(row) }]));
    return ids.flatMap((id) => byId.get(id) ?? []);
}
