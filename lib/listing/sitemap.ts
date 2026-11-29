import "server-only";

import { ListingService } from "@/lib/listing/service";
import prisma from "@/lib/prismadb";

const LISTINGS_PER_SITEMAP = 10_000;

const publicListingWhere = async () => ({ id: { in: await ListingService.getPublicListingIds() } });

export async function listingSitemapCount() {
  const total = (await ListingService.getPublicListingIds()).length;
  return Math.max(1, Math.ceil(total / LISTINGS_PER_SITEMAP));
}

export const listingSitemapPath = (id: number) => `/studio/sitemap/${id}.xml`;

export async function listingSitemapPage(id: number) {
  return prisma.listing.findMany({
    where: await publicListingWhere(),
    select: { id: true, createdAt: true, updatedAt: true, slug: true },
    orderBy: { createdAt: "asc" },
    skip: id * LISTINGS_PER_SITEMAP,
    take: LISTINGS_PER_SITEMAP,
  });
}

export async function latestListingUpdate() {
  const latest = await prisma.listing.findFirst({
    where: await publicListingWhere(),
    select: { updatedAt: true, createdAt: true },
    orderBy: { updatedAt: "desc" },
  });
  return latest ? latest.updatedAt ?? latest.createdAt : undefined;
}
