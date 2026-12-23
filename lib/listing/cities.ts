import "server-only";

import { unstable_cache } from "next/cache";
import { cache } from "react";

import { STUDIOS_TAG } from "@/lib/listing/cacheTags";
import { categoriesOf, MIN_CATEGORY_LISTINGS, STUDIO_CATEGORIES, type StudioCategory } from "@/lib/listing/categories";
import { hourlyPrice } from "@/lib/listing/seo";
import { ListingService } from "@/lib/listing/service";
import { loadStudioCards } from "@/lib/listing/studioCards";
import prisma from "@/lib/prismadb";
import type { BreadcrumbItem } from "@/lib/seo";
import { shuffleCopy } from "@/lib/shuffle";
import type { StudioFeedItem } from "@/types/listing";

import { cityCategoryPath, cityPath, citySlug } from "./cityPaths";
import { METRO_REGIONS } from "./regions";
import { locationState } from "./utils";

export const STUDIOS_TRAIL: BreadcrumbItem[] = [
  { name: "Home", href: "/" },
  { name: "Studios", href: "/studios" },
];

export const cityTrail = (city: string): BreadcrumbItem[] => [...STUDIOS_TRAIL, { name: city, href: cityPath(city) }];

const MIN_CITY_LISTINGS = 2;

async function queryPublishedListings() {
  const covers = await ListingService.getPublicListingCovers();
  if (covers.size === 0) return [];

  const listings = await prisma.listing.findMany({
    where: { id: { in: [...covers.keys()] } },
    select: {
      id: true,
      title: true,
      category: true,
      type: true,
      venueTypes: true,
      setFeatures: true,
      locationValue: true,
      price: true,
      listingType: true,
      carpetArea: true,
      maximumPax: true,
      minimumBookingHours: true,
      instantBooking: true,
      avgReviewRating: true,
      actualLocation: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return listings.map(({ actualLocation, title, createdAt, updatedAt, ...listing }) => ({
    ...listing,
    title: title.trim(),
    imageSrc: covers.get(listing.id)?.imageSrc ?? [],
    state: locationState(actualLocation),
    modified: (updatedAt ?? createdAt).toISOString(),
  }));
}

export type PublishedListing = Awaited<ReturnType<typeof queryPublishedListings>>[number];

export const getPublishedListings = cache(
  unstable_cache(queryPublishedListings, ["published-listings-v1"], { revalidate: 3600, tags: [STUDIOS_TAG] })
);

export type CityEntry = {
  city: string;
  slug: string;
  locationValues: string[];
  state?: string;
  count: number;
  fromPrice?: number;
  lastModified: string;
  categoryCounts: Record<string, number>;
  cities?: string[];
};

const lowerPrice = (current: number | undefined, candidate: number | undefined) =>
  candidate && (!current || candidate < current) ? candidate : current;

export function buildCityDirectory(listings: PublishedListing[]): CityEntry[] {
  const bySlug = new Map<string, CityEntry>();
  for (const listing of listings) {
    const city = listing.locationValue?.trim();
    const slug = city ? citySlug(city) : "";
    if (!city || !slug) continue;

    let entry = bySlug.get(slug);
    if (!entry) {
      entry = { city, slug, locationValues: [], count: 0, lastModified: listing.modified, categoryCounts: {} };
      bySlug.set(slug, entry);
    }
    for (const category of categoriesOf(listing)) {
      entry.categoryCounts[category.slug] = (entry.categoryCounts[category.slug] ?? 0) + 1;
    }
    if (!entry.locationValues.includes(listing.locationValue)) entry.locationValues.push(listing.locationValue);
    entry.count += 1;
    entry.state ??= listing.state;
    entry.fromPrice = lowerPrice(entry.fromPrice, hourlyPrice(listing));
    if (listing.modified > entry.lastModified) entry.lastModified = listing.modified;
  }

  return Array.from(bySlug.values()).sort((a, b) => b.count - a.count || a.city.localeCompare(b.city));
}

const sumCounts = (records: Record<string, number>[]) =>
  records.reduce<Record<string, number>>((total, record) => {
    for (const [key, value] of Object.entries(record)) total[key] = (total[key] ?? 0) + value;
    return total;
  }, {});

const mergeMetro = (name: string, members: CityEntry[]): CityEntry => ({
  city: name,
  slug: citySlug(name),
  locationValues: members.flatMap((member) => member.locationValues),
  count: members.reduce((total, member) => total + member.count, 0),
  fromPrice: members.reduce<number | undefined>((lowest, member) => lowerPrice(lowest, member.fromPrice), undefined),
  lastModified: members.reduce((latest, member) => (member.lastModified > latest ? member.lastModified : latest), ""),
  categoryCounts: sumCounts(members.map((member) => member.categoryCounts)),
  cities: members.map((member) => member.city),
});

export const metrosOf = (directory: CityEntry[]) =>
  METRO_REGIONS.flatMap(({ name, cities }) => {
    const slugs = new Set(cities.map(citySlug));
    const members = directory.filter((entry) => slugs.has(entry.slug));
    const count = members.reduce((total, member) => total + member.count, 0);
    return members.length > 1 && count >= MIN_CITY_LISTINGS ? [mergeMetro(name, members)] : [];
  });

export function placesOf(listings: PublishedListing[]) {
  const directory = buildCityDirectory(listings);
  return {
    listings,
    cities: directory.filter((entry) => entry.count >= MIN_CITY_LISTINGS),
    metros: metrosOf(directory),
  };
}

export type Places = ReturnType<typeof placesOf>;

export const getPlaces = cache(async () => placesOf(await getPublishedListings()));

export const allPlaces = ({ metros, cities }: Places) => [...metros, ...cities];

export const placeIn = (places: Places, slug: string) => allPlaces(places).find((entry) => entry.slug === slug);

export const metroIn = ({ metros }: Places, city: string) => {
  const slug = citySlug(city);
  return metros.find((metro) => metro.cities?.some((member) => citySlug(member) === slug));
};

export const listingsIn = ({ listings }: Places, place: CityEntry) =>
  listings.filter((listing) => place.locationValues.includes(listing.locationValue));

export function coveredPlaces({ metros, cities }: Places) {
  const inMetro = new Set(metros.flatMap((metro) => metro.cities ?? []));
  return [...metros, ...cities.filter((entry) => !inMetro.has(entry.city))];
}

export const getCityDirectory = async () => (await getPlaces()).cities;

export const getPlaceDirectory = async () => allPlaces(await getPlaces());

export async function landingPlaceFor(city: string) {
  const places = await getPlaces();
  return places.cities.find((entry) => entry.slug === citySlug(city)) ?? metroIn(places, city);
}

export async function placeIndex() {
  try {
    const places = await getPlaces();
    return { all: allPlaces(places), covered: coveredPlaces(places) };
  } catch (error) {
    console.error("[CityDirectory] Unavailable:", error instanceof Error ? error.message : error);
    return { all: [], covered: [] };
  }
}

export const coveredCityNames = async () => (await placeIndex()).covered.map((place) => place.city);

export const isCategoryPublished = (entry: CityEntry, category: StudioCategory) =>
  (entry.categoryCounts[category.slug] ?? 0) >= MIN_CATEGORY_LISTINGS;

export const publishedCategories = (entry: CityEntry) =>
  STUDIO_CATEGORIES
    .filter((category) => isCategoryPublished(entry, category))
    .sort((a, b) => entry.categoryCounts[b.slug] - entry.categoryCounts[a.slug]);

export const categoryLink = (place: CityEntry, category: StudioCategory) => ({
  label: `${category.name} in ${place.city}`,
  category: category.name,
  place: place.city,
  count: place.categoryCounts[category.slug] ?? 0,
  href: cityCategoryPath(place.city, category),
});

export function popularSearches(places: CityEntry[], limit: number) {
  const rounds = places.map(publishedCategories);
  const depth = Math.max(0, ...rounds.map((categories) => categories.length));
  return Array.from({ length: depth }, (_, rank) =>
    places.flatMap((place, index) => {
      const category = rounds[index][rank];
      return category ? [categoryLink(place, category)] : [];
    })
  )
    .flat()
    .slice(0, limit);
}

export async function getFeaturedStudios(limit: number): Promise<StudioFeedItem[]> {
  const bookable = (await getPublishedListings()).filter((listing) => listing.listingType === "STANDARD");
  return loadStudioCards(shuffleCopy(bookable).slice(0, limit).map((listing) => listing.id));
}
