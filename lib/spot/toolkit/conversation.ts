import { randomBytes } from "node:crypto";

import { z } from "zod";

import { ListingService } from "@/lib/listing/service";
import prisma from "@/lib/prismadb";
import { DAY_MS } from "@/lib/time";
import { buildWhatsAppUrl } from "@/lib/whatsapp/urls";

import { briefPatchSchema, mergeBrief } from "../brief";
import { MAX_PLANS_PER_CONVERSATION, SHORTLIST_TTL_DAYS } from "../config";
import { maskContactDetails } from "../guardrails";
import { searchHelp } from "../help";
import { draftPlan } from "../planner";
import { assertBookableDate, dateKey, type Handler, resolveStudioId, studioInput, ToolInputError } from "./context";

const shortlistSchema = z.object({
    studio_ids: z.array(studioInput).min(2).max(6),
    date: dateKey.optional(),
    note: z.string().trim().max(200).optional(),
});

export const createShortlistLink: Handler = async (raw, ctx) => {
    const input = shortlistSchema.parse(raw);
    const ids = Array.from(new Set(input.studio_ids.map((ref) => resolveStudioId(ref, ctx))));
    const listings = await ListingService.getPublicListingIds(ids);
    if (listings.length < 2) throw new ToolInputError("A shortlist needs at least two current studios. Search again.");

    const token = randomBytes(9).toString("base64url");
    await prisma.spotShortlist.create({
        data: {
            token,
            conversationId: ctx.state.id,
            listingIds: ids.filter((id) => listings.includes(id)),
            date: input.date ?? null,
            note: input.note ? maskContactDetails(input.note) : null,
            expiresAt: new Date(Date.now() + SHORTLIST_TTL_DAYS * DAY_MS),
        },
    });
    const path = `/shortlist/${token}`;
    ctx.emit({ type: "card", card: { type: "shortlist", url: path, count: listings.length } });
    return {
        result: {
            created: true,
            studios: listings.length,
            valid_days: SHORTLIST_TTL_DAYS,
        },
    };
};

export const draftPlanTool: Handler = async (_raw, ctx) => {
    const made = [...ctx.state.transcript.flatMap((message) => message.cards), ...ctx.turnCards].filter((card) => card.type === "plan").length;
    if (made >= MAX_PLANS_PER_CONVERSATION) {
        return { result: { created: false, note: "Plan limit reached for this conversation. Refine the existing plan in words instead." } };
    }
    const card = await draftPlan(ctx.state.brief, ctx.state.id, ctx.signal);
    ctx.emit({ type: "card", card });
    return {
        result: {
            created: true,
            title: card.title,
            blocks: card.schedule.length,
            shots: card.shots.length,
            has_budget_split: card.budget.length > 0,
            note: "The plan card is on screen. Do not repeat its contents.",
        },
    };
};

export const searchHelpTool: Handler = async (raw) => {
    const { query } = z.object({ query: z.string().trim().min(2).max(200) }).parse(raw);
    const articles = searchHelp(query);
    return {
        result: articles.length
            ? { articles: articles.map((article) => ({ title: article.title, text: article.body, page: article.path })) }
            : { articles: [], note: "Nothing on this in the help pages. Do not guess; offer a handover to the team." },
    };
};

export const updateBrief: Handler = async (raw, ctx) => {
    const patch = briefPatchSchema.parse(raw);
    if (patch.date) assertBookableDate(patch.date);
    ctx.state.brief = mergeBrief(ctx.state.brief, patch);
    ctx.emit({ type: "brief", brief: ctx.state.brief });
    return { result: { saved: true } };
};

const handoffSchema = z.object({
    reason: z.string().trim().min(3).max(160),
    summary: z.string().trim().max(400).optional(),
});

export const handoffToHuman: Handler = async (raw, ctx) => {
    const input = handoffSchema.parse(raw);
    const reason = maskContactDetails(input.reason);
    ctx.state.status = "HANDED_OFF";
    const summary = maskContactDetails(input.summary ?? "");
    const message = `Hi ContCave, I was chatting with your assistant (ref ${ctx.state.id.slice(-6)}). ${summary || reason}`;
    ctx.emit({ type: "card", card: { type: "handoff", url: buildWhatsAppUrl(message), reason } });
    return {
        handedOff: reason,
        result: { handed_over: true, note: "The team has the conversation. Tell the customer they can also continue on WhatsApp using the button shown." },
    };
};
