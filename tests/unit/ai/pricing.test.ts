import { describe, expect, it } from "vitest";

import { addUsage, cacheHitRate, emptyUsage, usageCostUsd } from "@/lib/ai/pricing";

describe("usageCostUsd", () => {
    it("prices each kind of token at Claude Haiku 5.5's published rate", () => {
        const million = { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 1_000_000 };
        expect(usageCostUsd("claude-haiku-5-5", million)).toBeCloseTo(0.1 + 0.5 + 0.01 + 0.125, 10);
    });

    it("prices a typical Spot turn", () => {
        const turn = { inputTokens: 1_200, outputTokens: 400, cacheReadTokens: 9_000, cacheWriteTokens: 2_000 };
        expect(usageCostUsd("claude-haiku-5-5", turn)).toBeCloseTo((1_200 * 0.1 + 400 * 0.5 + 9_000 * 0.01 + 2_000 * 0.125) / 1_000_000, 12);
    });

    it("returns null for a model without a known price instead of guessing", () => {
        expect(usageCostUsd("some-other-model", emptyUsage())).toBeNull();
    });
});

describe("cacheHitRate", () => {
    it("is the share of prompt tokens served from the cache", () => {
        expect(cacheHitRate({ inputTokens: 100, outputTokens: 999, cacheReadTokens: 800, cacheWriteTokens: 100 })).toBeCloseTo(0.8, 10);
    });

    it("is null when there were no prompt tokens", () => {
        expect(cacheHitRate(emptyUsage())).toBeNull();
    });
});

describe("addUsage", () => {
    it("adds every token kind", () => {
        const a = { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4 };
        expect(addUsage(a, a)).toEqual({ inputTokens: 2, outputTokens: 4, cacheReadTokens: 6, cacheWriteTokens: 8 });
    });
});
