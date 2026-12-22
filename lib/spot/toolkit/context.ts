import { z } from "zod";

import { addDaysToDateKey, BOOKING_HORIZON_DAYS, isDateKey, istDateKey } from "@/lib/booking/dayAvailability";
import { OBJECT_ID_PATTERN } from "@/lib/db/objectId";

import type { ConversationState } from "../store";
import type { SpotCard, SpotEvent } from "../types";

export type ToolContext = {
    state: ConversationState;
    emit: (event: SpotEvent) => void;
    customerText: string;
    signal: AbortSignal;
    turnCards: SpotCard[];
};

type ToolOutcome = {
    result: Record<string, unknown>;
    handedOff?: string;
};

export type Handler = (input: unknown, ctx: ToolContext) => Promise<ToolOutcome>;

export class ToolInputError extends Error {}

export const studioInput = z.string().trim().min(1).max(40);
const CARD_NUMBER = /^#?(\d{1,2})$/;

function latestSearchIds(history: ToolContext["state"]["history"]): string[] {
    for (let index = history.length - 1; index >= 0; index--) {
        const message = history[index];
        if (message.role !== "tool") continue;
        try {
            const parsed = JSON.parse(message.content) as { studios?: Array<{ card_position?: unknown; id?: unknown }> };
            if (Array.isArray(parsed.studios) && parsed.studios.some((studio) => typeof studio.card_position === "number")) {
                return parsed.studios.map((studio) => String(studio.id));
            }
        } catch {
            continue;
        }
    }
    return [];
}

export function resolveStudioId(ref: string, ctx: ToolContext): string {
    if (OBJECT_ID_PATTERN.test(ref)) return ref;
    const card = CARD_NUMBER.exec(ref);
    if (!card) throw new ToolInputError("Pass the studio's card_position from the latest search, or its id.");
    const id = latestSearchIds(ctx.state.history)[Number(card[1]) - 1];
    if (!id) throw new ToolInputError(`There is no card ${card[1]} in the latest search. Search again.`);
    return id;
}

export const dateKey = z.string().refine(isDateKey, "Use YYYY-MM-DD");
export const clock = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:MM");

export function assertBookableDate(date: string) {
    const today = istDateKey(new Date());
    if (date < today) throw new ToolInputError(`That date has passed. Today is ${today}.`);
    if (date > addDaysToDateKey(today, BOOKING_HORIZON_DAYS)) {
        throw new ToolInputError(`Bookings open up to ${BOOKING_HORIZON_DAYS} days ahead.`);
    }
}
