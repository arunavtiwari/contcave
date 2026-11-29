import { describe, expect, it } from "vitest";

import type { ListingCardData } from "@/components/listing/ListingCard";
import { bookingDetailPath } from "@/lib/reservation/links";
import { getListingHref } from "@/lib/utils/listing-client";

const studio = (overrides: Partial<ListingCardData> = {}): ListingCardData => ({
  id: "abc",
  slug: "studio-one",
  price: 1000,
  status: "VERIFIED",
  active: true,
  listingType: "STANDARD",
  userId: "owner",
  ...overrides,
});

describe("getListingHref", () => {
  it("links a published studio to its public page", () => {
    expect(getListingHref(studio())).toBe("/studio/studio-one");
  });

  it("does not link a guest to an unpublished or inactive studio", () => {
    expect(getListingHref(studio({ status: "PENDING" }))).toBeNull();
    expect(getListingHref(studio({ active: false }), undefined, { id: "guest", role: "CUSTOMER" })).toBeNull();
  });

  it("links a curated studio even before verification", () => {
    expect(getListingHref(studio({ status: "PENDING", listingType: "CURATED" }))).toBe("/studio/studio-one");
  });

  it("keeps the link for the owner and admins, who can preview it", () => {
    expect(getListingHref(studio({ status: "PENDING" }), undefined, { id: "owner", role: "OWNER" })).toBe("/studio/studio-one");
    expect(getListingHref(studio({ status: "PENDING" }), undefined, { id: "staff", role: "ADMIN" })).toBe("/studio/studio-one");
  });

  it("links feed data without a status as before", () => {
    expect(getListingHref(studio({ status: undefined }))).toBe("/studio/studio-one");
  });
});

describe("bookingDetailPath", () => {
  it("opens the booking on the guest's bookings or the host's reservations", () => {
    expect(bookingDetailPath("r1", false)).toBe("/dashboard/bookings?booking=r1");
    expect(bookingDetailPath("r1", true)).toBe("/dashboard/reservations?booking=r1");
  });
});
