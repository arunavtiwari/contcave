import { describe, expect, it, vi } from "vitest";

import { type ChatMessage, chatStream, toClaudeMessages } from "@/lib/spot/model";

const { stream } = vi.hoisted(() => ({ stream: vi.fn() }));

vi.mock("@/lib/ai/claude", () => ({ CLAUDE_MODEL: "claude-test", claudeClient: () => ({ messages: { stream } }) }));
vi.mock("@/lib/ai/usage", () => ({ recordAiUsage: vi.fn(), tokenUsageOf: vi.fn() }));

const SILENCE_MS = 50;

const call = (id: string, name: string, args: Record<string, unknown>) => ({
    id,
    type: "function" as const,
    function: { name, arguments: JSON.stringify(args) },
});

describe("toClaudeMessages", () => {
    it("moves system text into the system prompt", () => {
        const { system, messages } = toClaudeMessages([
            { role: "system", content: "Be brief." },
            { role: "system", content: "Use rupees." },
            { role: "user", content: "Hi" },
        ]);
        expect(system).toBe("Be brief.\n\nUse rupees.");
        expect(messages).toEqual([{ role: "user", content: "Hi" }]);
    });

    it("replays tool calls as tool_use blocks and groups their results in one user message", () => {
        const history: ChatMessage[] = [
            { role: "user", content: "Podcast studio in Delhi" },
            { role: "assistant", content: "Searching.", tool_calls: [call("a1", "search_studios", { city: "Delhi" }), call("a2", "check_date", { day: "2026-11-19" })] },
            { role: "tool", tool_call_id: "a1", content: '{"count":3}' },
            { role: "tool", tool_call_id: "a2", content: '{"free":true}' },
        ];
        const { messages } = toClaudeMessages(history);

        expect(messages[1]).toEqual({
            role: "assistant",
            content: [
                { type: "text", text: "Searching." },
                { type: "tool_use", id: "a1", name: "search_studios", input: { city: "Delhi" } },
                { type: "tool_use", id: "a2", name: "check_date", input: { day: "2026-11-19" } },
            ],
        });
        expect(messages[2]).toEqual({
            role: "user",
            content: [
                { type: "tool_result", tool_use_id: "a1", content: '{"count":3}' },
                { type: "tool_result", tool_use_id: "a2", content: '{"free":true}' },
            ],
        });
        expect(messages).toHaveLength(3);
    });

    it("drops stored tool calls whose ids Claude can't accept, with their results", () => {
        const { messages } = toClaudeMessages([
            { role: "user", content: "x" },
            { role: "assistant", content: "Looking.", tool_calls: [call("call:1/x", "search_studios", {})] },
            { role: "tool", tool_call_id: "call:1/x", content: "{}" },
            { role: "assistant", content: "Done." },
        ]);
        expect(messages).toEqual([
            { role: "user", content: "x" },
            { role: "assistant", content: [{ type: "text", text: "Looking." }] },
            { role: "assistant", content: [{ type: "text", text: "Done." }] },
        ]);
    });

    it("marks failed tool results as errors", () => {
        const { messages } = toClaudeMessages([
            { role: "user", content: "x" },
            { role: "assistant", content: "", tool_calls: [call("a1", "get_studio", {})] },
            { role: "tool", tool_call_id: "a1", content: '{"error":"studio_id: Use the studio id"}', is_error: true },
        ]);
        expect(messages[2]).toEqual({ role: "user", content: [{ type: "tool_result", tool_use_id: "a1", content: '{"error":"studio_id: Use the studio id"}', is_error: true }] });
    });

    it("drops empty assistant turns and survives malformed stored arguments", () => {
        const { messages } = toClaudeMessages([
            { role: "user", content: "x" },
            { role: "assistant", content: "" },
            { role: "assistant", content: "", tool_calls: [{ id: "b", type: "function", function: { name: "t", arguments: "{oops" } }] },
        ]);
        expect(messages).toEqual([
            { role: "user", content: "x" },
            { role: "assistant", content: [{ type: "tool_use", id: "b", name: "t", input: {} }] },
        ]);
    });
});

describe("thinking", () => {
    it("goes back ahead of the text and tool calls it led to", () => {
        const thinking = [{ type: "thinking" as const, thinking: "", signature: "sig" }];
        const { messages } = toClaudeMessages([
            { role: "user", content: "x" },
            { role: "assistant", content: "Looking.", thinking, tool_calls: [call("a1", "get_studio", {})] },
        ]);
        expect(messages[1].content).toEqual([
            ...thinking,
            { type: "text", text: "Looking." },
            { type: "tool_use", id: "a1", name: "get_studio", input: {} },
        ]);
    });
});

describe("chatStream", () => {
    it("keeps waiting on a silent reply until the turn's signal ends it", async () => {
        stream.mockImplementation((_params: unknown, { signal }: { signal: AbortSignal }) => ({
            on: () => undefined,
            finalMessage: () => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })),
        }));
        const turn = new AbortController();
        let settled = false;
        const reply = chatStream({ conversationId: "conv1", messages: [{ role: "user", content: "Hi" }], maxTokens: 10, signal: turn.signal }).finally(() => {
            settled = true;
        });

        await new Promise((resolve) => setTimeout(resolve, SILENCE_MS));
        expect(settled).toBe(false);

        turn.abort(new Error("turn deadline"));
        await expect(reply).rejects.toThrow("turn deadline");
    });
});
