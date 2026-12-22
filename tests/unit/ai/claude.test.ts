import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { AiUnavailableError, generateClaudeObject } from "@/lib/ai/claude";

const { create, recordAiUsage } = vi.hoisted(() => ({ create: vi.fn(), recordAiUsage: vi.fn() }));

vi.mock("@anthropic-ai/sdk", () => ({ default: class { messages = { create }; } }));
vi.mock("@/lib/ai/usage", () => ({ recordAiUsage, tokenUsageOf: (usage: unknown) => usage }));

const ask = () =>
    generateClaudeObject({ feature: "search.parse", label: "test", system: "s", input: "i", schema: z.object({ city: z.string() }), maxTokens: 100, timeoutMs: 1000 });

const answer = (stopReason: string, text: string) => ({ stop_reason: stopReason, usage: {}, content: [{ type: "thinking", thinking: "" }, { type: "text", text }] });

describe("generateClaudeObject", () => {
    beforeEach(() => {
        vi.stubEnv("ANTHROPIC_API_KEY", "test");
        create.mockReset();
        recordAiUsage.mockReset();
        return () => vi.unstubAllEnvs();
    });

    it("reads the answer after any thinking", async () => {
        create.mockResolvedValue(answer("end_turn", '{"city":"Delhi"}'));
        await expect(ask()).resolves.toEqual({ city: "Delhi" });
    });

    it("rejects a cut-off answer and still records its cost", async () => {
        create.mockResolvedValue(answer("max_tokens", '{"city":"Del'));
        await expect(ask()).rejects.toThrow("max_tokens");
        expect(recordAiUsage).toHaveBeenCalledOnce();
    });

    it("reports a refusal as unavailable", async () => {
        create.mockResolvedValue(answer("refusal", "I can't help"));
        await expect(ask()).rejects.toBeInstanceOf(AiUnavailableError);
    });

    it("is unavailable without an API key", async () => {
        vi.stubEnv("ANTHROPIC_API_KEY", "");
        await expect(ask()).rejects.toBeInstanceOf(AiUnavailableError);
        expect(create).not.toHaveBeenCalled();
    });
});
