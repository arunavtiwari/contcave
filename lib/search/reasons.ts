import "server-only";

import { unstable_cache } from "next/cache";
import { z } from "zod";

import { aiCacheKey, AiUnavailableError, claudeConfigured, generateClaudeObject } from "@/lib/ai/claude";
import { SEARCH_CONFIG } from "@/lib/search/config";
import { distanceReason, isGroundedReason } from "@/lib/search/explain";
import type { ExplainableResult } from "@/lib/search/service";
import type { ParsedQuery } from "@/schemas/search";

const MAX_REASONS = 2;
const MAX_REASON_LENGTH = 70;

const reasonsSchema = z.object({
    results: z.array(z.object({ id: z.string(), reasons: z.array(z.string()) })),
});

const REASONS_INSTRUCTIONS = [
    "You write one or two short reasons (at most eight words each) why each studio suits a customer's shoot.",
    "Use only the facts given for that studio. Never add numbers, features, prices, dates or availability that are not in its facts.",
    "Plain, specific language for Indian customers. No marketing words, no exclamation marks, no emojis.",
].join("\n");

type ReasonFacts = Record<string, unknown> & { id: string };

function factsFor(parsed: ParsedQuery, { candidate, facts }: ExplainableResult): ReasonFacts {
    return {
        id: candidate.id,
        studio: candidate.title,
        set: facts.match.setName,
        matchedFeatures: [...facts.match.matchedNeeds, ...facts.match.matchedVibes],
        listedForShootType: facts.match.shootTypeFit === 1 ? parsed.shootTypes[0] : null,
        fitsCrewOf: facts.crewFits ? parsed.crew : null,
        kmFromArea: parsed.area && facts.distanceKm !== null ? Number(facts.distanceKm.toFixed(1)) : null,
        area: parsed.area,
        withinBudget: facts.overBudgetBy === 0,
        rating: candidate.reviewCount ? candidate.avgReviewRating : null,
        reviews: candidate.reviewCount || null,
    };
}

async function writeWithAi(payload: string): Promise<Record<string, string[]>> {
    const written = await generateClaudeObject({
        feature: "search.reasons",
        label: "search reasons",
        maxTokens: SEARCH_CONFIG.ai.maxTokens.reasons,
        system: REASONS_INSTRUCTIONS,
        input: payload,
        schema: reasonsSchema,
        timeoutMs: SEARCH_CONFIG.timeoutsMs.reasons,
    });
    return Object.fromEntries(written.results.map((result) => [result.id, result.reasons]));
}

const cachedReasons = unstable_cache(writeWithAi, [SEARCH_CONFIG.cacheVersion, "search-reasons", aiCacheKey(REASONS_INSTRUCTIONS)], {
    revalidate: SEARCH_CONFIG.cacheSeconds,
});

const tidyReason = (reason: string) => reason.trim().replace(/\s+/g, " ").replace(/[.!]+$/, "");

export function usableReasons(written: string[], result: ExplainableResult, parsed: ParsedQuery): string[] {
    const distance = distanceReason(parsed, result.facts);
    const grounded = written
        .map(tidyReason)
        .filter((reason) => reason.length > 0 && reason.length <= MAX_REASON_LENGTH)
        .filter((reason) => isGroundedReason(reason, result.candidate, parsed, result.facts))
        .filter((reason) => !distance || !/\bkm\b/i.test(reason));
    return grounded.length ? (distance ? [distance, ...grounded] : grounded).slice(0, MAX_REASONS) : [];
}

export async function writeAiReasons(parsed: ParsedQuery, results: ExplainableResult[], allowAi: boolean): Promise<Record<string, string[]>> {
    if (!allowAi || !results.length || !claudeConfigured()) return {};
    try {
        const written = await cachedReasons(JSON.stringify(results.map((result) => factsFor(parsed, result))));
        return Object.fromEntries(results.flatMap((result) => {
            const reasons = usableReasons(written[result.id] ?? [], result, parsed);
            return reasons.length ? [[result.id, reasons]] : [];
        }));
    } catch (error) {
        if (!(error instanceof AiUnavailableError)) console.error("[ai-search] AI reasons failed; keeping templates.", error);
        return {};
    }
}
