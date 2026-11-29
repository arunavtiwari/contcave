import "server-only";

import type { Prisma } from "@prisma/client";
import { unstable_cache } from "next/cache";

import { STUDIOS_TAG } from "@/lib/listing/cacheTags";
import { hydratableListingFilter, PUBLIC_STUDIO, readRawNumber } from "@/lib/listing/feedQuery";
import prisma from "@/lib/prismadb";

const LISTINGS_PER_SITEMAP = 10_000;
const SITEMAP_CACHE = { revalidate: 3600, tags: [STUDIOS_TAG] };

const PUBLIC_MATCH = { $match: hydratableListingFilter(PUBLIC_STUDIO) };
const LAST_MODIFIED = { $dateToString: { date: { $ifNull: ["$updatedAt", "$createdAt"] } } };

type SitemapListing = { id: string; slug?: string | null; lastModified: string };

const aggregate = async <Row>(pipeline: Record<string, unknown>[]) =>
  (await prisma.listing.aggregateRaw({ pipeline: pipeline as unknown as Prisma.InputJsonValue[] })) as unknown as Row[];

export const listingSitemapCount = unstable_cache(
  async () => {
    const [row] = await aggregate<{ total: unknown }>([PUBLIC_MATCH, { $count: "total" }]);
    const total = row ? readRawNumber(row.total) : 0;
    return Math.max(1, Math.ceil(total / LISTINGS_PER_SITEMAP));
  },
  ["listing-sitemap-count-v1"],
  SITEMAP_CACHE
);

export const listingSitemapPath = (id: number) => `/studio/sitemap/${id}.xml`;

export const listingSitemapPage = unstable_cache(
  (id: number) =>
    aggregate<SitemapListing>([
      PUBLIC_MATCH,
      { $sort: { createdAt: 1, _id: 1 } },
      { $skip: id * LISTINGS_PER_SITEMAP },
      { $limit: LISTINGS_PER_SITEMAP },
      { $project: { _id: 0, id: { $toString: "$_id" }, slug: 1, lastModified: LAST_MODIFIED } },
    ]),
  ["listing-sitemap-page-v1"],
  SITEMAP_CACHE
);

const latestListingModified = unstable_cache(
  async () => {
    const [latest] = await aggregate<{ lastModified: string }>([
      PUBLIC_MATCH,
      { $sort: { updatedAt: -1 } },
      { $limit: 1 },
      { $project: { _id: 0, lastModified: LAST_MODIFIED } },
    ]);
    return latest?.lastModified ?? null;
  },
  ["listing-sitemap-latest-v1"],
  SITEMAP_CACHE
);

export async function latestListingUpdate() {
  const latest = await latestListingModified();
  return latest ? new Date(latest) : undefined;
}
