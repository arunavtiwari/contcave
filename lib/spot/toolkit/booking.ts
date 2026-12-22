import { z } from "zod";

import { checkBookingSlot, loadDayAvailability } from "@/lib/availability";
import { MINUTES_PER_DAY, minutesToLabel } from "@/lib/booking/dayAvailability";
import { quoteBooking as priceBooking } from "@/lib/pricing";
import { labelToMinutes } from "@/lib/scheduling";
import { freeWindows } from "@/lib/search/availability";
import { pluralize } from "@/lib/strings";

import { assertBookableDate, clock, dateKey, type Handler, studioInput, ToolInputError } from "./context";
import { loadPublicListing, STUDIO_GONE, studioRef } from "./studio";

const availabilitySchema = z.object({
    studio_id: studioInput,
    date: dateKey,
    hours: z.number().min(0.5).max(24).optional(),
});

export const checkAvailability: Handler = async (raw, ctx) => {
    const input = availabilitySchema.parse(raw);
    assertBookableDate(input.date);
    const listing = await loadPublicListing(input.studio_id, ctx);
    const studio = studioRef(listing);

    if (listing.listingType === "CURATED") {
        return {
            result: {
                studio: listing.title,
                online_booking: false,
                note: "Curated studio: availability is confirmed by the ContCave team, not online. Offer a handover.",
            },
        };
    }

    const day =
        (await loadDayAvailability({ listingId: listing.id, date: input.date, includeCalendar: true }).catch((error: unknown) => {
            console.warn("[spot] calendar availability failed, retrying without the calendar", { listingId: listing.id, error });
            return null;
        })) ??
        (await loadDayAvailability({ listingId: listing.id, date: input.date }));
    if (!day) throw new ToolInputError(STUDIO_GONE);

    const minimumHours = day.minimumMinutes / 60;
    if (!day.hours) {
        const closedReason = day.closedBy === "misconfigured" ? "Opening hours are not set up for this studio." : "The studio is closed on this date.";
        ctx.emit({
            type: "card",
            card: { type: "availability", studio, date: input.date, openHours: null, windows: [], minimumHours, closedReason },
        });
        return { result: { studio: listing.title, date: input.date, open: false, reason: closedReason } };
    }

    const windows = freeWindows(day, Math.round((input.hours ?? 0) * 60), []).map((window) => ({
        from: minutesToLabel(window.start),
        to: minutesToLabel(window.end),
    }));
    const openHours = `${minutesToLabel(day.hours.start)} – ${minutesToLabel(day.hours.end)}`;

    ctx.emit({
        type: "card",
        card: {
            type: "availability",
            studio,
            date: input.date,
            openHours,
            windows,
            minimumHours,
            closedReason: windows.length ? null : "No free slot long enough on this date.",
        },
    });

    return {
        result: {
            studio: listing.title,
            date: input.date,
            open: true,
            opening_hours: openHours,
            minimum_hours: minimumHours,
            free_windows: windows,
            ...(listing.hasSets ? { note: "This studio has several sets; the windows are when at least one set is free." } : {}),
        },
    };
};

const quoteSchema = z.object({
    studio_id: studioInput,
    date: dateKey,
    start_time: clock,
    hours: z.number().min(0.5).max(24),
});

export const quoteBooking: Handler = async (raw, ctx) => {
    const input = quoteSchema.parse(raw);
    assertBookableDate(input.date);
    const listing = await loadPublicListing(input.studio_id, ctx);

    if (listing.listingType === "CURATED") {
        return { result: { studio: listing.title, online_booking: false, note: "Curated studio: pricing is confirmed by the ContCave team. Offer a handover." } };
    }
    if (listing.hasSets) {
        return {
            result: {
                studio: listing.title,
                needs_set_choice: true,
                sets: listing.sets.slice(0, 10).map((set) => ({ name: set.name, price_per_hour: set.price })),
                note: "This studio is priced by the sets chosen. The exact total is shown on the studio page once sets are picked; use start_booking.",
            },
        };
    }
    if (!listing.price) throw new ToolInputError("This studio has no hourly price published. Offer a handover.");

    const start = labelToMinutes(input.start_time);
    const end = start + Math.round(input.hours * 60);
    if (end > MINUTES_PER_DAY) throw new ToolInputError("That runs past midnight. Choose an earlier start or fewer hours.");
    const from = minutesToLabel(start);
    const to = minutesToLabel(end);

    const conflict = await checkBookingSlot({ listingId: listing.id, date: input.date, startTime: from, endTime: to, setIds: [] });
    if (conflict) {
        return { result: { studio: listing.title, date: input.date, from, to, available: false, reason: conflict } };
    }

    const { hours: billedHours, subtotal, gstAmount, total } = priceBooking({
        baseHourlyRate: listing.price,
        durationMinutes: end - start,
        selectedSetIds: [],
        sets: [],
        pricingType: null,
        selectedPackage: null,
    });
    const hoursLabel = pluralize(billedHours, "hour");
    const note = "Add-ons and paid equipment, if you pick any, are added on the studio page.";

    ctx.emit({
        type: "card",
        card: {
            type: "quote",
            studio: studioRef(listing),
            date: input.date,
            from,
            to,
            hours: input.hours,
            lines: [{ label: `${hoursLabel} × ₹${listing.price.toLocaleString("en-IN")}`, amount: subtotal }],
            gst: gstAmount,
            total,
            note,
        },
    });

    return {
        result: {
            studio: listing.title,
            date: input.date,
            from,
            to,
            hours: input.hours,
            billed_hours: billedHours,
            available: true,
            price_per_hour: listing.price,
            subtotal,
            gst: gstAmount,
            total,
            note,
        },
    };
};

const startSchema = z.object({
    studio_id: studioInput,
    date: dateKey.optional(),
    start_time: clock.optional(),
    hours: z.number().min(0.5).max(24).optional(),
});

export const startBooking: Handler = async (raw, ctx) => {
    const input = startSchema.parse(raw);
    const listing = await loadPublicListing(input.studio_id, ctx);
    if (listing.listingType === "CURATED") {
        return { result: { studio: listing.title, online_booking: false, note: "Curated studio: it cannot be booked online. Offer a handover." } };
    }
    const start = input.start_time ? labelToMinutes(input.start_time) : null;
    const end = start !== null && input.hours ? start + Math.round(input.hours * 60) : null;
    const studio = studioRef(listing);
    ctx.emit({
        type: "card",
        card: {
            type: "book",
            studio,
            date: input.date ?? null,
            from: start !== null ? minutesToLabel(start) : null,
            to: end !== null && end <= MINUTES_PER_DAY ? minutesToLabel(end) : null,
        },
    });
    return {
        result: {
            studio: listing.title,
            booking_page_shown: true,
            note: "The customer chooses the slot and pays on the studio page. Nothing is booked yet.",
        },
    };
};
