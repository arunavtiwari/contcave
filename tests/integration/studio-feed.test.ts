import crypto from "node:crypto";

import { describe, expect, it } from "vitest";

import { addDaysToDateKey, istDateKey } from "@/lib/booking/dayAvailability";
import type { LatLng } from "@/lib/geo";
import type { BrowseSort } from "@/lib/listing/browseSort";
import { matchesCategory, STUDIO_CATEGORIES } from "@/lib/listing/categories";
import { toGeoPoint } from "@/lib/listing/location";
import { ListingService } from "@/lib/listing/service";
import type { StudioFeedFilters } from "@/schemas/listing";

import { createUserFixture, prisma } from "../support/db";
import { readRunState, trackCreated } from "../support/run-state";

type FixtureInput = {
  name: string;
  latlng?: LatLng;
  listingType?: "STANDARD" | "CURATED";
  createdAt: string;
  type?: string[];
  venueTypes?: string[];
  category?: string;
  operationalDays?: { start: string; end: string } | { days: string[] };
  operationalHours?: { start: string; end: string };
  minimumBookingHours?: number;
  setNames?: string[];
  setFeatures?: string[];
  price?: number | null;
  priceRange?: [number, number];
  avgReviewRating?: number;
};

const ORIGIN: LatLng = [28.6315, 77.2167];

function offsetNorth([lat, lng]: LatLng, km: number): LatLng {
  return [lat + km / 111.32, lng];
}

async function createFeedListing(ownerId: string, city: string, input: FixtureInput) {
  const listing = await prisma.listing.create({
    data: {
      slug: `qa-feed-${crypto.randomUUID()}`,
      title: `${city} ${input.name}`,
      description: "<p>QA studio feed fixture.</p>",
      imageSrc: ["https://assets.contcave.com/e2e/placeholder-studio.png"],
      category: input.category ?? "Indoor Studio",
      locationValue: city,
      actualLocation: input.latlng ? { latlng: input.latlng, label: city, value: city } : undefined,
      ...(input.latlng ? { locationPoint: toGeoPoint(input.latlng) } : {}),
      price: input.price !== undefined ? input.price : input.listingType === "CURATED" ? null : 1500,
      priceRangeMin: input.priceRange?.[0],
      priceRangeMax: input.priceRange?.[1],
      ...(input.avgReviewRating !== undefined ? { avgReviewRating: input.avgReviewRating } : {}),
      listingType: input.listingType ?? "STANDARD",
      userId: ownerId,
      amenities: [],
      otherAmenities: [],
      type: input.type ?? [],
      venueTypes: input.venueTypes ?? [],
      setFeatures: input.setFeatures ?? [],
      status: "VERIFIED",
      active: true,
      createdAt: new Date(input.createdAt),
      operationalDays: input.operationalDays,
      operationalHours: input.operationalHours ?? { start: "9:00 AM", end: "9:00 PM" },
      minimumBookingHours: input.minimumBookingHours,
      hasSets: Boolean(input.setNames?.length),
      sets: input.setNames?.length
        ? { create: input.setNames.map((name, position) => ({ name, position, price: 1000 })) }
        : undefined,
    },
    include: { sets: true },
  });
  trackCreated("listing", listing.id);
  return listing;
}

async function createReservation(params: { listingId: string; userId: string; date: string; startTime: string; endTime: string; setIds?: string[] }) {
  const reservation = await prisma.reservation.create({
    data: {
      listingId: params.listingId,
      userId: params.userId,
      bookingId: `QA-${crypto.randomUUID()}`,
      startDate: new Date(`${params.date}T00:00:00.000Z`),
      startTime: params.startTime,
      endTime: params.endTime,
      totalPrice: 1500,
      status: "CONFIRMED",
      setIds: params.setIds ?? [],
    },
  });
  trackCreated("reservation", reservation.id);
}

async function pageAll(
  filters: StudioFeedFilters,
  origin: LatLng | null,
  size: number,
  order: BrowseSort = "recommended"
) {
  const ids: string[] = [];
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page += 1) {
    const result = await ListingService.getListingFeedPage({ filters, sort: { region: null, origin, order }, page, size });
    expect(result.origin).toEqual(origin);
    ids.push(...result.items.map((item) => item.id));
    totalPages = result.totalPages;
  }
  expect(totalPages).toBe(Math.max(1, Math.ceil(ids.length / size)));
  return ids;
}

describe("studio feed service", () => {
  it("pages nearest-first by page number without duplicates or gaps", async () => {
    const suffix = `feed-geo-${Date.now()}`;
    const city = `${readRunState().runId} Geo`;
    const { user } = await createUserFixture({ role: "OWNER", verified: true, suffix });
    const near = await createFeedListing(user.id, city, { name: "Near", latlng: offsetNorth(ORIGIN, 1), createdAt: "2026-01-01" });
    const mid = await createFeedListing(user.id, city, { name: "Mid", latlng: offsetNorth(ORIGIN, 5), createdAt: "2026-01-02" });
    const midCurated = await createFeedListing(user.id, city, { name: "Mid curated", latlng: offsetNorth(ORIGIN, 5), listingType: "CURATED", createdAt: "2026-01-03" });
    const far = await createFeedListing(user.id, city, { name: "Far", latlng: offsetNorth(ORIGIN, 40), createdAt: "2026-01-04" });
    const unlocated = await createFeedListing(user.id, city, { name: "Unlocated", createdAt: "2026-01-05" });
    const filters = { locationValues: [city] };

    const expected = [near.id, mid.id, midCurated.id, far.id, unlocated.id];
    for (const size of [1, 2, 3, 12]) {
      expect(await pageAll(filters, ORIGIN, size)).toEqual(expected);
    }
    const first = await ListingService.getListingFeedPage({ filters, sort: { region: null, origin: ORIGIN, order: "recommended" }, size: 2 });
    expect(first.nearest?.city).toBe(city);
    expect(first.nearest?.km).toBeGreaterThan(0.9);
    expect(first.nearest?.km).toBeLessThan(1.1);

    expect(await pageAll(filters, null, 2)).toEqual([near.id, mid.id, far.id, unlocated.id, midCurated.id]);
  });

  it("pages each order by page number, with absent values last", async () => {
    const suffix = `feed-order-${Date.now()}`;
    const city = `${readRunState().runId} Order`;
    const { user } = await createUserFixture({ role: "OWNER", verified: true, suffix });

    const far = await createFeedListing(user.id, city, { name: "Far cheap top", latlng: offsetNorth(ORIGIN, 30), price: 500, avgReviewRating: 4.9, createdAt: "2026-03-01" });
    const near = await createFeedListing(user.id, city, { name: "Near dear mid", latlng: offsetNorth(ORIGIN, 2), price: 9000, avgReviewRating: 3.1, createdAt: "2026-03-02" });
    const mid = await createFeedListing(user.id, city, { name: "Mid mid low", latlng: offsetNorth(ORIGIN, 10), price: 2500, avgReviewRating: 1.5, createdAt: "2026-03-03" });
    const bare = await createFeedListing(user.id, city, { name: "Bare", price: null, createdAt: "2026-03-04" });
    const filters = { locationValues: [city] };

    const expected: Record<BrowseSort, string[]> = {
      recommended: [near.id, mid.id, far.id, bare.id],
      distance: [near.id, mid.id, far.id, bare.id],
      price_asc: [far.id, mid.id, near.id, bare.id],
      price_desc: [near.id, mid.id, far.id, bare.id],
      rating: [far.id, near.id, mid.id, bare.id],
    };

    for (const [order, ids] of Object.entries(expected) as [BrowseSort, string[]][]) {
      for (const size of [1, 2, 3, 12]) {
        expect(await pageAll(filters, ORIGIN, size, order), `${order} at size ${size}`).toEqual(ids);
      }
    }
    const page = await ListingService.getListingFeedPage({ filters, sort: { region: null, origin: ORIGIN, order: "price_asc" }, size: 12 });
    const byId = new Map(page.items.map((item) => [item.id, item]));
    expect(byId.get(near.id)?.distanceKm).toBeGreaterThan(1.9);
    expect(byId.get(near.id)?.distanceKm).toBeLessThan(2.1);
    expect(byId.get(bare.id)?.distanceKm).toBeNull();
  });

  it("sorts by listed price both ways with unpriced studios last", async () => {
    const suffix = `feed-price-${Date.now()}`;
    const city = `${readRunState().runId} Price`;
    const { user } = await createUserFixture({ role: "OWNER", verified: true, suffix });
    const cheap = await createFeedListing(user.id, city, { name: "Cheap", price: 800, latlng: offsetNorth(ORIGIN, 30), createdAt: "2026-06-01" });
    const mid = await createFeedListing(user.id, city, { name: "Mid", price: 1500, latlng: offsetNorth(ORIGIN, 1), createdAt: "2026-06-02" });
    const pricey = await createFeedListing(user.id, city, { name: "Pricey", price: 3000, createdAt: "2026-06-03" });
    const estimated = await createFeedListing(user.id, city, { name: "Estimated", listingType: "CURATED", priceRange: [1000, 2000], createdAt: "2026-06-04" });
    const onDemand = await createFeedListing(user.id, city, { name: "On demand", listingType: "CURATED", createdAt: "2026-06-05" });

    expect(await pageAll({ locationValues: [city] }, ORIGIN, 2, "price_asc"))
      .toEqual([cheap.id, estimated.id, mid.id, pricey.id, onDemand.id]);
    expect(await pageAll({ locationValues: [city] }, ORIGIN, 2, "price_desc"))
      .toEqual([pricey.id, mid.id, estimated.id, cheap.id, onDemand.id]);
  });

  it("category filter matches matchesCategory for every category", async () => {
    const suffix = `feed-category-${Date.now()}`;
    const city = `${readRunState().runId} Category`;
    const { user } = await createUserFixture({ role: "OWNER", verified: true, suffix });
    const fixtures: FixtureInput[] = [
      { name: "Legacy podcast", type: ["Podcast Recording"], createdAt: "2026-03-01" },
      { name: "Podcast venue", venueTypes: ["Podcast Studio"], createdAt: "2026-03-02" },
      { name: "Legacy outdoor", category: "Outdoor Studio", createdAt: "2026-03-03" },
      { name: "Venue overrides category", category: "Outdoor Studio", venueTypes: ["Event Space"], createdAt: "2026-03-04" },
      { name: "Cyclorama", category: "Cyclorama Studio", type: ["Brand Campaign Shoot"], createdAt: "2026-03-05" },
      { name: "Reels", type: ["YouTube Videos", "Food & Beverage"], venueTypes: ["Café / Restaurant"], createdAt: "2026-03-06" },
      { name: "Dropped use case", type: ["Meeting"], category: "Co-working Space", createdAt: "2026-03-07" },
      { name: "Infinity cyc", setFeatures: ["Infinity White Cyc"], createdAt: "2026-03-08" },
      { name: "Chroma", setFeatures: ["Green Screen", "Natural Light"], createdAt: "2026-03-09" },
    ];
    const created = [];
    for (const fixture of fixtures) created.push(await createFeedListing(user.id, city, fixture));

    for (const category of STUDIO_CATEGORIES) {
      const expected = created.filter((listing) => matchesCategory(listing, category)).map((listing) => listing.id).sort();
      const actual = (await pageAll({ locationValues: [city], studioCategory: category.slug }, null, 2)).sort();
      expect(actual, category.slug).toEqual(expected);
    }
  });

  it("place search keeps only studios within the radius, nearest first", async () => {
    const suffix = `feed-radius-${Date.now()}`;
    const city = `${readRunState().runId} Radius`;
    const { user } = await createUserFixture({ role: "OWNER", verified: true, suffix });
    const near = await createFeedListing(user.id, city, { name: "5km", latlng: offsetNorth(ORIGIN, 5), createdAt: "2026-05-01" });
    const edge = await createFeedListing(user.id, city, { name: "14km", latlng: offsetNorth(ORIGIN, 14), createdAt: "2026-05-02" });
    await createFeedListing(user.id, city, { name: "30km", latlng: offsetNorth(ORIGIN, 30), createdAt: "2026-05-03" });
    await createFeedListing(user.id, city, { name: "No location", createdAt: "2026-05-04" });

    expect(await pageAll({ locationValues: [city], near: ORIGIN, radiusKm: 15 }, ORIGIN, 1)).toEqual([near.id, edge.id]);
  });

  it("date filter keeps only studios with a bookable slot that day", async () => {
    const suffix = `feed-date-${Date.now()}`;
    const city = `${readRunState().runId} Date`;
    const { user: owner } = await createUserFixture({ role: "OWNER", verified: true, suffix });
    const { user: customer } = await createUserFixture({ role: "CUSTOMER", suffix });
    const date = addDaysToDateKey(istDateKey(new Date()), 7);
    const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(`${date}T12:00:00+05:30`).getUTCDay()];

    const open = await createFeedListing(owner.id, city, { name: "Open", createdAt: "2026-04-01" });
    const fullyBooked = await createFeedListing(owner.id, city, { name: "Fully booked", createdAt: "2026-04-02" });
    await createReservation({ listingId: fullyBooked.id, userId: customer.id, date, startTime: "9:00 AM", endTime: "9:00 PM" });
    const oneSetFree = await createFeedListing(owner.id, city, { name: "One set free", createdAt: "2026-04-03", setNames: ["A", "B"] });
    await createReservation({ listingId: oneSetFree.id, userId: customer.id, date, startTime: "9:00 AM", endTime: "9:00 PM", setIds: [oneSetFree.sets[0].id] });
    const closedDay = await createFeedListing(owner.id, city, { name: "Closed day", createdAt: "2026-04-04" });
    await prisma.dayStatus.create({ data: { listingId: closedDay.id, date: new Date(`${date}T00:00:00.000Z`), listingActive: false, startTime: "", endTime: "" } });
    const reopened = await createFeedListing(owner.id, city, {
      name: "Reopened weekday",
      createdAt: "2026-04-05",
      operationalDays: { days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].filter((day) => day !== weekday) },
    });
    await prisma.dayStatus.create({ data: { listingId: reopened.id, date: new Date(`${date}T00:00:00.000Z`), listingActive: true, startTime: "10:00", endTime: "14:00" } });
    const tooShort = await createFeedListing(owner.id, city, { name: "Window too short", createdAt: "2026-04-06", minimumBookingHours: 2 });
    await createReservation({ listingId: tooShort.id, userId: customer.id, date, startTime: "9:00 AM", endTime: "8:00 PM" });

    const found = await pageAll({ locationValues: [city], date }, null, 2);
    expect(found.sort()).toEqual([open.id, oneSetFree.id, reopened.id].sort());
    expect(await pageAll({ locationValues: [city] }, null, 2)).toHaveLength(6);
  });
});
