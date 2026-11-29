export type TokenUsage = {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
};

type ModelPrice = {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
};

export const PRICES_CHECKED_ON = "2026-11-03";

const PER_MILLION = 1_000_000;

const MODEL_PRICES_USD_PER_MILLION: Record<string, ModelPrice> = {
    "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

export const emptyUsage = (): TokenUsage => ({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });

export function addUsage(total: TokenUsage, usage: TokenUsage): TokenUsage {
    return {
        inputTokens: total.inputTokens + usage.inputTokens,
        outputTokens: total.outputTokens + usage.outputTokens,
        cacheReadTokens: total.cacheReadTokens + usage.cacheReadTokens,
        cacheWriteTokens: total.cacheWriteTokens + usage.cacheWriteTokens,
    };
}

export function usageCostUsd(model: string, usage: TokenUsage): number | null {
    const price = MODEL_PRICES_USD_PER_MILLION[model];
    if (!price) return null;
    return (
        (usage.inputTokens * price.input
            + usage.outputTokens * price.output
            + usage.cacheReadTokens * price.cacheRead
            + usage.cacheWriteTokens * price.cacheWrite) / PER_MILLION
    );
}

export function cacheHitRate(usage: TokenUsage): number | null {
    const promptTokens = usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
    return promptTokens > 0 ? usage.cacheReadTokens / promptTokens : null;
}
