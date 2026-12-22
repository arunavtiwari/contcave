import { z } from "zod";

import { listingPath } from "@/lib/listing/seo";
import { ListingService } from "@/lib/listing/service";
import prisma from "@/lib/prismadb";

import { maskContactDetails } from "../guardrails";
import type { StudioRef } from "../types";
import { type Handler, resolveStudioId, studioInput, type ToolContext, ToolInputError } from "./context";

export const studioRef = (listing: { id: string; slug?: string | null; title: string }): StudioRef => ({
    id: listing.id,
    title: listing.title,
    url: listingPath(listing),
});

export const STUDIO_GONE = "That studio is not available. Search again to get current studios.";

export async function loadPublicListing(ref: string, ctx: ToolContext) {
    const [publicId] = await ListingService.getPublicListingIds([resolveStudioId(ref, ctx)]);
    if (!publicId) throw new ToolInputError(STUDIO_GONE);
    const listing = await prisma.listing.findFirst({
        where: { id: publicId },
        select: {
            id: true,
            slug: true,
            title: true,
            description: true,
            locationValue: true,
            price: true,
            extraHourPrice: true,
            minimumBookingHours: true,
            maximumPax: true,
            carpetArea: true,
            amenities: true,
            otherAmenities: true,
            type: true,
            venueTypes: true,
            aesthetics: true,
            setFeatures: true,
            hasSets: true,
            instantBooking: true,
            listingType: true,
            priceRangeMin: true,
            priceRangeMax: true,
            avgReviewRating: true,
            operationalDays: true,
            operationalHours: true,
            equipmentPolicy: true,
            equipment: { select: { name: true, pricing: true, price: true, priceUnit: true } },
            sets: { select: { id: true, name: true, price: true }, orderBy: { position: "asc" } },
            packages: {
                where: { isActive: true },
                select: { title: true, offeredPrice: true, durationHours: true },
            },
        },
    });
    if (!listing) throw new ToolInputError(STUDIO_GONE);
    return listing;
}

export const getStudio: Handler = async (raw, ctx) => {
    const { studio_id } = z.object({ studio_id: studioInput }).parse(raw);
    const listing = await loadPublicListing(studio_id, ctx);
    const curated = listing.listingType === "CURATED";
    const hours = listing.operationalHours as { start?: string; end?: string } | null;
    const days = listing.operationalDays as { start?: string; end?: string } | null;

    return {
        result: {
            id: listing.id,
            name: listing.title,
            city: listing.locationValue,
            online_booking: !curated,
            description: maskContactDetails(listing.description).replace(/\s+/g, " ").slice(0, 700),
            price_per_hour: listing.price,
            price_range: curated && listing.priceRangeMin && listing.priceRangeMax ? { min: listing.priceRangeMin, max: listing.priceRangeMax } : null,
            extra_hour_price: listing.extraHourPrice,
            minimum_hours: listing.minimumBookingHours,
            max_people: listing.maximumPax,
            area_sqft: listing.carpetArea,
            rating: listing.avgReviewRating ? Math.round(listing.avgReviewRating * 10) / 10 : null,
            open: hours?.start && hours?.end ? `${hours.start} to ${hours.end}` : null,
            open_days: days?.start && days?.end ? `${days.start} to ${days.end}` : null,
            confirms_instantly: listing.instantBooking ? "yes, when it starts at least 24 hours from now; sooner needs the host's approval" : "no, the host approves each booking",
            good_for: listing.type.slice(0, 6),
            venue: listing.venueTypes.slice(0, 4),
            look: listing.aesthetics.slice(0, 6),
            features: listing.setFeatures.slice(0, 10),
            amenities: [...listing.amenities, ...listing.otherAmenities].slice(0, 14),
            equipment: listing.equipment.slice(0, 14).map((item) => ({
                name: item.name,
                pricing: item.pricing,
                ...(item.pricing === "paid" && item.price ? { price: item.price, per: item.priceUnit ?? "per_booking" } : {}),
            })),
            sets: listing.hasSets ? listing.sets.slice(0, 10).map((set) => ({ name: set.name, price_per_hour: set.price })) : [],
            packages: listing.packages.slice(0, 6).map((pkg) => ({ name: pkg.title, price: pkg.offeredPrice, hours: pkg.durationHours })),
        },
    };
};
