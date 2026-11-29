import "server-only";

import { createHash } from "node:crypto";

import { unstable_cache } from "next/cache";

import { loadAmenityNames } from "@/lib/listing/amenityNames";
import { STUDIOS_TAG } from "@/lib/listing/cacheTags";
import { ListingService } from "@/lib/listing/service";
import prisma from "@/lib/prismadb";
import { getPlainTextFromHTML } from "@/lib/richText";
import { SEARCH_CONFIG } from "@/lib/search/config";
import { redactPersonalData } from "@/lib/search/redact";

const LISTING_BATCH = 50;

const SEARCH_DOC_SELECT = {
    id: true,
    title: true,
    description: true,
    category: true,
    type: true,
    venueTypes: true,
    aesthetics: true,
    setFeatures: true,
    amenities: true,
    otherAmenities: true,
    locationValue: true,
    sets: { select: { name: true, description: true, aesthetics: true, setFeatures: true } },
    reviews: { select: { comment: true }, orderBy: { createdAt: "desc" as const }, take: SEARCH_CONFIG.searchDocReviewSnippets },
} as const;

type SearchDocSource = Awaited<ReturnType<typeof loadSources>>[number];

async function loadSources(ids: string[]) {
    const [listings, amenityNamesOf] = await Promise.all([
        prisma.listing.findMany({ where: { id: { in: ids } }, select: SEARCH_DOC_SELECT }),
        loadAmenityNames(),
    ]);
    return listings.map((listing) => ({
        ...listing,
        amenityNames: amenityNamesOf(listing.amenities),
    }));
}

function buildSearchText(source: SearchDocSource) {
    const parts = [
        source.title,
        source.category,
        source.locationValue,
        getPlainTextFromHTML(source.description, SEARCH_CONFIG.searchDocMaxChars),
        [...source.type, ...source.venueTypes, ...source.aesthetics, ...source.setFeatures].join(", "),
        [...source.amenityNames, ...source.otherAmenities].join(", "),
        ...source.sets.map((set) =>
            [set.name, getPlainTextFromHTML(set.description, SEARCH_CONFIG.searchDocMaxChars), ...set.aesthetics, ...set.setFeatures].join(", ")
        ),
        ...source.reviews.map((review) => review.comment),
    ];
    return redactPersonalData(parts.filter(Boolean).join(". ")).slice(0, SEARCH_CONFIG.searchDocMaxChars);
}

const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");

export async function refreshSearchDocs(listingIds?: string[]) {
    const ids = await ListingService.getHydratableListingIds({ active: true, status: "VERIFIED" }, listingIds);
    const existing = await prisma.listingSearchDoc.findMany({
        where: listingIds ? { listingId: { in: listingIds } } : undefined,
        select: { listingId: true, hash: true },
    });
    const known = new Map(existing.map((doc) => [doc.listingId, doc]));
    const results: { id: string; status: "indexed" | "removed" }[] = [];

    for (let start = 0; start < ids.length; start += LISTING_BATCH) {
        const sources = await loadSources(ids.slice(start, start + LISTING_BATCH));
        const changed = sources
            .map((source) => ({ source, text: buildSearchText(source) }))
            .map((entry) => ({ ...entry, hash: hashOf(entry.text) }))
            .filter(({ source, hash }) => known.get(source.id)?.hash !== hash);

        await Promise.all(
            changed.map(({ source, text, hash }) =>
                prisma.listingSearchDoc.upsert({
                    where: { listingId: source.id },
                    create: { listingId: source.id, text, hash },
                    update: { text, hash },
                })
            )
        );
        results.push(...changed.map(({ source }) => ({ id: source.id, status: "indexed" as const })));
    }

    const live = new Set(ids);
    const stale = existing.map((doc) => doc.listingId).filter((id) => !live.has(id));
    if (!stale.length) return results;
    if (!listingIds && !ids.length) {
        console.warn("[ai-search] No live listings found; keeping existing search docs.");
        return results;
    }
    await prisma.listingSearchDoc.deleteMany({ where: { listingId: { in: stale } } });
    results.push(...stale.map((id) => ({ id, status: "removed" as const })));
    return results;
}

const cachedSearchDocs = unstable_cache(
    async (listingIds: string[]) => {
        const docs = await prisma.listingSearchDoc.findMany({
            where: { listingId: { in: listingIds } },
            select: { listingId: true, text: true },
        });
        return docs.map((doc): [string, string] => [doc.listingId, doc.text]);
    },
    ["search-docs-v1"],
    { revalidate: SEARCH_CONFIG.studioCacheSeconds, tags: [STUDIOS_TAG] },
);

export async function loadSearchDocs(listingIds: string[]): Promise<Map<string, string>> {
    if (!listingIds.length) return new Map();
    return new Map(await cachedSearchDocs([...listingIds].sort()));
}
