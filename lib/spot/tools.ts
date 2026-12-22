import "server-only";

import { z } from "zod";

import { checkAvailability, quoteBooking, startBooking } from "./toolkit/booking";
import { type Handler, type ToolContext, ToolInputError } from "./toolkit/context";
import { createShortlistLink, draftPlanTool, handoffToHuman, searchHelpTool, updateBrief } from "./toolkit/conversation";
import { searchStudios } from "./toolkit/search";
import { getStudio } from "./toolkit/studio";

export { resolveStudioId, type ToolContext } from "./toolkit/context";
export { type StudioSearchInput, toParsedQuery } from "./toolkit/search";
export { TOOL_DEFINITIONS, TOOL_STATUS } from "./toolSpecs";

const HANDLERS: Record<string, Handler> = {
    update_brief: updateBrief,
    search_studios: searchStudios,
    get_studio: getStudio,
    check_availability: checkAvailability,
    quote_booking: quoteBooking,
    draft_plan: draftPlanTool,
    create_shortlist_link: createShortlistLink,
    start_booking: startBooking,
    search_help: searchHelpTool,
    handoff_to_human: handoffToHuman,
};

export type ToolRun = { result: Record<string, unknown>; ok: boolean; rejected?: boolean; error?: string; handedOff?: string; ms: number };

export async function runTool(name: string, input: unknown, ctx: ToolContext): Promise<ToolRun> {
    const started = performance.now();
    const handler = HANDLERS[name];
    if (!handler) return { ok: false, rejected: true, error: "unknown_tool", result: { error: `There is no tool called ${name}.` }, ms: 0 };
    try {
        const outcome = await handler(input ?? {}, ctx);
        return { ok: true, result: outcome.result, handedOff: outcome.handedOff, ms: performance.now() - started };
    } catch (error) {
        const ms = performance.now() - started;
        if (error instanceof z.ZodError) {
            const issue = error.issues[0];
            const message = `${issue.path.join(".") || "input"}: ${issue.message}`;
            return { ok: false, rejected: true, error: message, result: { error: message }, ms };
        }
        if (error instanceof ToolInputError) return { ok: false, rejected: true, error: error.message, result: { error: error.message }, ms };
        console.error(`[spot] tool ${name} failed`, error instanceof Error ? error.message : error);
        return {
            ok: false,
            error: error instanceof Error ? error.message : "unknown",
            result: { error: "That lookup failed on our side. Apologise briefly and offer to try again or hand over to the team." },
            ms,
        };
    }
}
