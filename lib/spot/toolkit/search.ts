import { z } from "zod";

import { loadStudioCards } from "@/lib/listing/studioCards";
import { searchWithParsedQuery } from "@/lib/search/service";
import { AESTHETIC_LABELS, USE_CASE_LABELS, VENUE_TYPE_LABELS } from "@/lib/taxonomy";
import { EMPTY_QUERY, matchLabels, NEED_LABELS, type ParsedQuery, parsedQuerySchema } from "@/schemas/search";

import type { StudioPick } from "../types";
import { assertBookableDate, clock, dateKey, type Handler } from "./context";

const optionalList = <T extends z.ZodType>(item: T) => z.array(item).optional().default([]);

const searchSchema = z.object({
    city: z.string().optional(),
    area: z.string().optional(),
    dates: optionalList(dateKey),
    start_time: clock.optional(),
    hours: z.number().optional(),
    people: z.number().int().optional(),
    budget_min: z.number().int().optional(),
    budget_max: z.number().int().optional(),
    budget_per: z.enum(["hour", "shoot"]).optional(),
    shoot_types: optionalList(z.string()),
    needs: optionalList(z.string()),
    looks: optionalList(z.string()),
    venue_types: optionalList(z.string()),
    limit: z.number().int().min(1).max(6).optional(),
});

export type StudioSearchInput = z.input<typeof searchSchema>;

export function toParsedQuery(raw: unknown): { parsed: ParsedQuery; limit: number } {
    const input = searchSchema.parse(raw);
    for (const date of input.dates) assertBookableDate(date);
    const parsed = parsedQuerySchema.parse({
        ...EMPTY_QUERY,
        city: input.city ?? null,
        area: input.area ?? null,
        dates: input.dates,
        startTime: input.start_time ?? null,
        hours: input.hours ?? null,
        crew: input.people ?? null,
        budgetMin: input.budget_min ?? null,
        budgetMax: input.budget_max ?? null,
        budgetBasis: input.budget_per === "hour" ? "hourly" : "total",
        shootTypes: matchLabels(USE_CASE_LABELS, input.shoot_types),
        needs: matchLabels(NEED_LABELS, input.needs),
        vibes: matchLabels(AESTHETIC_LABELS, input.looks),
        venueTypes: matchLabels(VENUE_TYPE_LABELS, input.venue_types),
    });
    return { parsed, limit: input.limit ?? 4 };
}

export const searchStudios: Handler = async (raw, ctx) => {
    const { parsed, limit } = toParsedQuery(raw);
    const { view } = await searchWithParsedQuery(parsed, ctx.customerText, { now: new Date(), allowAi: false, visitor: null });

    if (view.state === "needCity") {
        return { result: { studios: [], note: "Ask which city. ContCave covers: " + view.cityOptions.join(", ") + "." } };
    }
    if (view.state === "notCovered") {
        return { result: { studios: [], note: `No studios in ${view.city} yet. ContCave covers: ${view.cityOptions.join(", ")}.` } };
    }
    if (view.state !== "results") return { result: { studios: [], note: "Not a studio search. Ask what they are shooting and where." } };

    const top = view.results.slice(0, limit);
    const studios = new Map((await loadStudioCards(top.map((result) => result.id))).map((studio) => [studio.id, studio]));
    const shown = top.flatMap((result) => {
        const studio = studios.get(result.id);
        return studio ? [{ result, studio }] : [];
    });
    const picks = shown.map(({ result, studio }): StudioPick => ({
        studio,
        href: result.href,
        estimate: result.estimate,
        availability: result.availability,
        fallback: result.fallback,
    }));
    if (picks.length) ctx.emit({ type: "card", card: { type: "studios", items: picks, notices: view.notices } });

    return {
        result: {
            city: view.cityLabel,
            notices: view.notices,
            studios: shown.map(({ result }, index) => ({
                card_position: index + 1,
                id: result.id,
                name: result.title,
                location: result.location,
                price: result.estimate,
                availability: result.availability,
                online_booking: result.listingType !== "CURATED",
                closest_alternative: result.fallback,
                why: result.reasons,
                caveats: result.caveats,
            })),
        },
    };
};
