import "server-only";

import { randomUUID } from "node:crypto";

import { addDaysToDateKey, istDateKey } from "@/lib/booking/dayAvailability";
import { redactPersonalData } from "@/lib/search/redact";

import { isBriefEmpty } from "./brief";
import {
    MAX_TOOL_CALLS_PER_ROUND,
    MAX_TOOL_ROUNDS,
    MAX_TURNS_PER_CONVERSATION,
    SPOT_HISTORY_COST_CAP_CHARS,
    SPOT_MAX_TOKENS,
    SPOT_TURN_MS,
} from "./config";
import { checkReply, collectDates, collectNumbers, escapePromptText, MaskedStream } from "./guardrails";
import { searchHelp } from "./help";
import { windowHistory } from "./history";
import { type ChatMessage, chatStream } from "./model";
import { spotSystemPrompt } from "./prompts";
import { type ConversationState, logToolCall, saveTurn } from "./store";
import { runTool, TOOL_DEFINITIONS, TOOL_STATUS, type ToolContext } from "./tools";
import type { SpotCard, SpotEvent, TranscriptMessage } from "./types";

export type TurnInput = {
    state: ConversationState;
    text: string;
    user: { id: string; firstName: string | null; isHost: boolean } | null;
    emit: (event: SpotEvent) => void;
};

export type TurnResult = { handedOff: string | null };

const PARAGRAPH = "\n\n";
const FALLBACK_WITH_RESULTS =
    "Here are the studios that fit. Open one to check its slots and the full price, or tell me what to change: area, date, time or budget.";
const FALLBACK_UNAVAILABLE =
    "I couldn't pull that together just now. Please try again in a moment, or message the ContCave team on WhatsApp and a person will help.";
const LONG_CONVERSATION_REPLY =
    "We've covered a lot here, so I've asked the ContCave team to pick this up and get it sorted for you. You can continue with them on WhatsApp using the button above.";
const ALREADY_WITH_TEAM_REPLY =
    "The ContCave team already has this conversation and will pick up your message. You can also continue with them on WhatsApp using the button above.";
const CLOSING_REPLY = "I've pulled that together above. What would you like to do next?";

function contextBlock(input: TurnInput): string {
    const today = istDateKey(new Date());
    const weekday = new Date(`${today}T00:00:00.000Z`).toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" });
    const who = input.user
        ? `signed in${input.user.firstName ? ` as ${escapePromptText(input.user.firstName)}` : ""}${input.user.isHost ? " (studio host)" : ""}`
        : "not signed in";
    const brief = isBriefEmpty(input.state.brief) ? "none yet" : escapePromptText(JSON.stringify(input.state.brief));
    const week = Array.from({ length: 8 }, (_, offset) => {
        const key = addDaysToDateKey(today, offset);
        const name = new Date(`${key}T00:00:00.000Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
        return `${name} ${key}`;
    }).join(", ");
    return [
        "<context>",
        `today: ${weekday}, ${today} (India time)`,
        `coming days: ${week}`,
        `customer: ${who}`,
        `brief so far: ${brief}`,
        ...searchHelp(input.text, 1).map(
            (article) => `ContCave policy that applies (${article.title}), answer only from this: ${article.body}`
        ),
        "</context>",
    ].join("\n");
}

const customerTurnContent = (input: TurnInput) => `${contextBlock(input)}${PARAGRAPH}${escapePromptText(redactPersonalData(input.text))}`;

const TOO_MANY_CALLS = `Not run: call at most ${MAX_TOOL_CALLS_PER_ROUND} tools per reply.`;

function dateCheckSuggestion(card: Extract<SpotCard, { type: "studios" }>, state: ConversationState): string[] {
    const index = card.items.findIndex((pick) => pick.studio.listingType !== "CURATED");
    if (index < 0) return [];
    const check = state.brief.date ? "Check my date" : "Check this Saturday";
    if (index > 0) return [`${check} at ${card.items[index].studio.title}`];
    return [state.brief.date ? `${check} on the first one` : check];
}

function suggestionsFor(cards: SpotCard[], state: ConversationState): string[] {
    const types = new Set(cards.map((card) => card.type));
    if (types.has("handoff")) return [];
    if (types.has("quote")) return ["Book this studio", "Plan the shoot day", "Show me other options"];
    if (types.has("availability")) return ["Price it for 4 hours", "Try another date", "Show similar studios"];
    if (types.has("plan")) return ["Find studios for this", "Make it a half day", "Send me a shortlist"];
    if (types.has("shortlist") || types.has("book")) return ["Plan the shoot day", "What's the cancellation policy?"];
    const studios = cards.findLast((card) => card.type === "studios");
    if (studios) return [...dateCheckSuggestion(studios, state), "Show cheaper options", "Send me a shortlist"];
    if (isBriefEmpty(state.brief)) return ["Product shoot in Delhi", "Podcast studio in Mumbai", "Fashion shoot under ₹2,000/hr"];
    return [];
}

function withoutThinking(message: ChatMessage): ChatMessage {
    if (message.role !== "assistant" || !message.thinking) return message;
    const { thinking: _thinking, ...rest } = message;
    return rest;
}

type Conversation = {
    input: TurnInput;
    ctx: ToolContext;
    masked: MaskedStream;
    show: (text: string) => void;
    onHandoff: (reason: string) => void;
};

async function converse({ input, ctx, masked, show, onHandoff }: Conversation): Promise<string | null> {
    const { state, emit } = input;
    const system = spotSystemPrompt({ host: input.user?.isHost });
    const windowStart = state.history.length - windowHistory(state.history, SPOT_HISTORY_COST_CAP_CHARS).length;

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        if (ctx.signal.aborted) return null;
        const result = await chatStream({
            conversationId: state.id,
            maxTokens: SPOT_MAX_TOKENS,
            messages: [{ role: "system", content: system }, ...state.history.slice(windowStart)],
            tools: TOOL_DEFINITIONS,
            signal: ctx.signal,
            onText: show,
        });

        if (result.stopReason === "refusal") return null;
        const calls = result.stopReason === "tool_use" ? result.toolCalls : [];

        if (calls.length === 0) {
            if (result.stopReason === "max_tokens" && !result.text.trim()) return null;
            state.history.push({ role: "assistant", content: result.text || "(no reply)" });
            return masked.text.trim();
        }

        state.history.push({
            role: "assistant",
            content: result.text,
            ...(result.thinking.length ? { thinking: result.thinking } : {}),
            tool_calls: calls.map((call) => ({ id: call.id, type: "function" as const, function: { name: call.name, arguments: call.arguments } })),
        });

        for (const [index, call] of calls.entries()) {
            if (index >= MAX_TOOL_CALLS_PER_ROUND) {
                state.history.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ error: TOO_MANY_CALLS }), is_error: true });
                continue;
            }
            emit({ type: "status", text: TOOL_STATUS[call.name as keyof typeof TOOL_STATUS] ?? "Working on it" });
            const args: unknown = JSON.parse(call.arguments);
            const run = await runTool(call.name, args, ctx);
            if (run.handedOff) onHandoff(run.handedOff);
            void logToolCall({ conversationId: state.id, tool: call.name, input: args, ok: run.ok, rejected: run.rejected, error: run.error, ms: run.ms });
            state.history.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(run.result), ...(run.ok ? {} : { is_error: true }) });
        }

        if (round === MAX_TOOL_ROUNDS - 1) {
            state.history.push({ role: "assistant", content: CLOSING_REPLY });
            show(`${masked.text ? PARAGRAPH : ""}${CLOSING_REPLY}`);
            return masked.text.trim();
        }
        if (masked.text) masked.push(PARAGRAPH);
    }
    return null;
}

export async function runTurn(input: TurnInput): Promise<TurnResult> {
    const { state, emit } = input;
    const cards: SpotCard[] = [];
    const deadline = AbortSignal.timeout(SPOT_TURN_MS);
    let handedOff: string | null = null;
    let shown = false;

    const ctx: ToolContext = {
        state,
        customerText: input.text,
        signal: deadline,
        turnCards: cards,
        emit: (event) => {
            if (event.type === "card") cards.push(event.card);
            emit(event);
        },
    };
    const showFinal = (text: string) => {
        shown = true;
        emit({ type: "text", delta: text });
    };

    const userMessage: TranscriptMessage = { id: randomUUID(), role: "user", text: input.text, cards: [], at: new Date().toISOString() };
    state.history.push({ role: "user", content: customerTurnContent(input) });

    let reply: string | null = null;

    if (state.turnCount >= MAX_TURNS_PER_CONVERSATION) {
        if (state.status !== "HANDED_OFF") {
            const run = await runTool("handoff_to_human", { reason: "Long conversation", summary: input.text.slice(0, 300) }, ctx);
            handedOff = run.handedOff ?? "Long conversation";
        }
        reply = handedOff ? LONG_CONVERSATION_REPLY : ALREADY_WITH_TEAM_REPLY;
        state.history.push({ role: "assistant", content: reply });
        showFinal(reply);
    } else {
        const masked = new MaskedStream();
        const show = (text: string) => {
            const safe = masked.push(text);
            if (safe) showFinal(safe);
        };
        try {
            const onHandoff = (reason: string) => {
                handedOff = reason;
            };
            reply = await converse({ input, ctx, masked, show, onHandoff });
            if (reply) {
                const rest = masked.flush();
                if (rest) showFinal(rest);
            }
        } catch (error) {
            const reason = deadline.aborted ? "turn deadline reached" : error instanceof Error ? error.message : error;
            console.error("[spot] model call failed", reason);
        }
    }

    if (!reply) {
        reply = cards.length > 0 ? FALLBACK_WITH_RESULTS : FALLBACK_UNAVAILABLE;
        if (state.history[state.history.length - 1]?.role !== "assistant") state.history.push({ role: "assistant", content: reply });
        if (shown) emit({ type: "replace", text: reply });
        else showFinal(reply);
    }
    const streamedText = reply;

    const sources = state.history.filter((message) => message.role === "tool" || message.role === "user").map((message) => message.content);
    const checked = checkReply(reply, collectNumbers([sources, state.brief]), {
        knownDates: collectDates([sources, state.brief]),
        pricesOnScreen: cards.some((card) => card.type === "studios" || card.type === "quote"),
    });
    if (checked.reasons.length > 0 && checked.text !== streamedText) {
        console.warn(`[spot] reply rewritten (${checked.reasons.join(", ")}) in ${state.id}`);
        emit({ type: "replace", text: checked.text });
    }

    for (let index = state.history.length - 1; index >= 0; index--) {
        const message = state.history[index];
        if (message.role === "assistant" && !message.tool_calls?.length) {
            message.content = checked.text;
            break;
        }
        if (message.role === "user") break;
    }

    state.history = state.history.map(withoutThinking);

    const assistantMessage: TranscriptMessage = { id: randomUUID(), role: "assistant", text: checked.text, cards, at: new Date().toISOString() };
    state.transcript.push(userMessage, assistantMessage);
    state.turnCount += 1;
    if (input.user && !state.userId) state.userId = input.user.id;

    const saved = await saveTurn(state, handedOff);
    if (!saved) console.warn(`[spot] turn in ${state.id} was not saved: another turn finished first`);

    const suggestions = suggestionsFor(cards, state);
    if (suggestions.length) emit({ type: "suggestions", items: suggestions });
    emit({ type: "done", message: assistantMessage, handedOff: Boolean(handedOff) });

    return { handedOff };
}
