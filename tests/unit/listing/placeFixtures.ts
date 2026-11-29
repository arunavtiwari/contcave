import type { PublishedListing } from "@/lib/listing/cities";

let sequence = 0;

export const studio = (overrides: Partial<PublishedListing> = {}): PublishedListing => {
    sequence += 1;
    return {
        id: `s${sequence}`,
        title: `Studio ${sequence}`,
        category: "Indoor Studio",
        type: [],
        venueTypes: ["Podcast Studio"],
        setFeatures: [],
        locationValue: "Delhi",
        imageSrc: [`https://assets.contcave.com/s${sequence}.jpg`],
        price: 1000,
        listingType: "STANDARD",
        carpetArea: null,
        maximumPax: null,
        minimumBookingHours: 2,
        instantBooking: false,
        avgReviewRating: null,
        state: "Delhi",
        modified: "2026-11-01T00:00:00.000Z",
        ...overrides,
    } as PublishedListing;
};
