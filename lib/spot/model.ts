import "server-only";

import type Anthropic from "@anthropic-ai/sdk";

import { CLAUDE_MODEL, claudeClient } from "@/lib/ai/claude";
import { recordAiUsage, tokenUsageOf } from "@/lib/ai/usage";

type ThinkingBlock = Anthropic.ThinkingBlock | Anthropic.RedactedThinkingBlock;

type ToolCall = { id: string; name: string; arguments: string };

type StoredToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

export type ChatMessage =
    | { role: "system"; content: string }
    | { role: "user"; content: string }
    | { role: "assistant"; content: string; tool_calls?: StoredToolCall[]; thinking?: ThinkingBlock[] }
    | { role: "tool"; tool_call_id: string; content: string; is_error?: boolean };

export type ToolSpec = {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
    strict?: boolean;
};

export type ChatResult = {
    thinking: ThinkingBlock[];
    text: string;
    toolCalls: ToolCall[];
    stopReason: Anthropic.StopReason | null;
};

type RequestOptions = {
    conversationId: string;
    messages: ChatMessage[];
    tools?: ToolSpec[];
    maxTokens: number;
    signal: AbortSignal;
    onText?: (delta: string) => void;
};

const TOOL_USE_ID = /^[a-zA-Z0-9_-]+$/;

const parseArgs = (raw: string): Record<string, unknown> => {
    try {
        const value: unknown = raw.trim() ? JSON.parse(raw) : {};
        return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
    } catch {
        return {};
    }
};

export function toClaudeMessages(messages: ChatMessage[]): { system: string; messages: Anthropic.MessageParam[] } {
    const system = messages.filter((message) => message.role === "system").map((message) => message.content).join("\n\n");
    const converted: Anthropic.MessageParam[] = [];

    for (const message of messages) {
        if (message.role === "system") continue;
        if (message.role === "user") {
            converted.push({ role: "user", content: message.content });
            continue;
        }
        if (message.role === "assistant") {
            const blocks: Anthropic.ContentBlockParam[] = [...(message.thinking ?? [])];
            if (message.content.trim()) blocks.push({ type: "text", text: message.content });
            for (const call of message.tool_calls ?? []) {
                if (TOOL_USE_ID.test(call.id)) blocks.push({ type: "tool_use", id: call.id, name: call.function.name, input: parseArgs(call.function.arguments) });
            }
            if (blocks.length) converted.push({ role: "assistant", content: blocks });
            continue;
        }
        if (!TOOL_USE_ID.test(message.tool_call_id)) continue;
        const result: Anthropic.ToolResultBlockParam = {
            type: "tool_result",
            tool_use_id: message.tool_call_id,
            content: message.content,
            ...(message.is_error ? { is_error: true } : {}),
        };
        const last = converted[converted.length - 1];
        if (last?.role === "user" && Array.isArray(last.content) && last.content.every((block) => block.type === "tool_result")) {
            last.content.push(result);
        } else {
            converted.push({ role: "user", content: [result] });
        }
    }
    return { system, messages: converted };
}

const toClaudeTools = (tools: ToolSpec[]): Anthropic.Tool[] =>
    tools.map(({ name, description, parameters, strict }) => ({
        name,
        description,
        input_schema: parameters as Anthropic.Tool.InputSchema,
        ...(strict ? { strict } : {}),
    }));

export async function chatStream(options: RequestOptions): Promise<ChatResult> {
    const { system, messages } = toClaudeMessages(options.messages);
    const stream = claudeClient().messages.stream(
        {
            model: CLAUDE_MODEL,
            max_tokens: options.maxTokens,
            ...(system ? { system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }] } : {}),
            messages,
            cache_control: { type: "ephemeral" },
            output_config: { effort: "low" },
            ...(options.tools?.length ? { tools: toClaudeTools(options.tools) } : {}),
        },
        { signal: options.signal },
    );
    stream.on("text", (delta) => options.onText?.(delta));

    let billed: Anthropic.Usage | null = null;
    stream.on("streamEvent", (event) => {
        if (event.type === "message_start") billed = event.message.usage;
        else if (event.type === "message_delta" && billed) billed = { ...billed, output_tokens: event.usage.output_tokens };
    });

    try {
        const message = await stream.finalMessage();
        const toolCalls = message.content
            .filter((block): block is Anthropic.ToolUseBlock => block.type === "tool_use")
            .map((block) => ({ id: block.id, name: block.name, arguments: JSON.stringify(block.input) }));
        const thinking = message.content.filter(
            (block): block is ThinkingBlock => block.type === "thinking" || block.type === "redacted_thinking"
        );
        const text = message.content
            .filter((block): block is Anthropic.TextBlock => block.type === "text")
            .map((block) => block.text)
            .join("");
        return { thinking, text, toolCalls, stopReason: message.stop_reason };
    } finally {
        if (billed) await recordAiUsage({ feature: "spot.chat", model: CLAUDE_MODEL, usage: tokenUsageOf(billed), conversationId: options.conversationId });
    }
}
