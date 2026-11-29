import "server-only";

import type Anthropic from "@anthropic-ai/sdk";

import type { TokenUsage } from "@/lib/ai/pricing";
import prisma from "@/lib/prismadb";

export const AI_FEATURES = {
    "spot.chat": "Spot chat",
    "spot.plan": "Spot shoot plans",
    "search.parse": "AI search",
    "search.reasons": "Search match reasons",
} as const;

export type AiFeature = keyof typeof AI_FEATURES;

export function tokenUsageOf(usage: Anthropic.Usage): TokenUsage {
    return {
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        cacheReadTokens: usage.cache_read_input_tokens ?? 0,
        cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
    };
}

export async function recordAiUsage(event: { feature: AiFeature; model: string; usage: TokenUsage; conversationId?: string | null }) {
    await prisma.aiUsageEvent
        .create({ data: { feature: event.feature, model: event.model, conversationId: event.conversationId ?? null, ...event.usage } })
        .catch((error) => console.error("[AI usage] Could not record usage", { feature: event.feature, error }));
}
