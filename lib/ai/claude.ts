import "server-only";

import { createHash } from "node:crypto";

import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { AutoParseableOutputFormat } from "@anthropic-ai/sdk/lib/parser";
import { z } from "zod";

import { type AiFeature, recordAiUsage, tokenUsageOf } from "@/lib/ai/usage";

export const CLAUDE_MODEL = "claude-haiku-5-5";

export class AiUnavailableError extends Error {}

export const claudeConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

let client: Anthropic | null = null;

export function claudeClient(): Anthropic {
    if (!claudeConfigured()) throw new AiUnavailableError("ANTHROPIC_API_KEY is not set");
    return (client ??= new Anthropic());
}

export const aiCacheKey = (...prompts: string[]) =>
    `${CLAUDE_MODEL}:${createHash("sha256").update(prompts.join("\u0000")).digest("hex").slice(0, 16)}`;

type JsonRequest<Schema extends z.ZodType> = {
    feature: AiFeature;
    conversationId?: string;
    label: string;
    system: string;
    input: string;
    schema: Schema;
    maxTokens: number;
    timeoutMs: number;
    signal?: AbortSignal;
};

type ObjectJsonSchema = Parameters<typeof jsonSchemaOutputFormat>[0];

const lenientFormat = (schema: z.ZodType): AutoParseableOutputFormat<unknown> =>
    jsonSchemaOutputFormat(z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as ObjectJsonSchema);

async function requestJson<Parsed>(request: JsonRequest<z.ZodType>, format: AutoParseableOutputFormat<Parsed>): Promise<Parsed> {
    const response = await claudeClient().messages.create(
        {
            model: CLAUDE_MODEL,
            max_tokens: request.maxTokens,
            system: request.system,
            messages: [{ role: "user", content: request.input }],
            output_config: { effort: "low", format },
        },
        { timeout: request.timeoutMs, maxRetries: 1, signal: request.signal },
    );
    await recordAiUsage({ feature: request.feature, model: CLAUDE_MODEL, usage: tokenUsageOf(response.usage), conversationId: request.conversationId });
    if (response.stop_reason === "refusal") throw new AiUnavailableError(`Claude ${request.label}: request declined`);
    const text = response.content.find((block) => block.type === "text")?.text;
    if (response.stop_reason !== "end_turn" || !text) throw new Error(`Claude ${request.label}: no complete output (stop: ${response.stop_reason})`);
    return format.parse(text);
}

export const generateClaudeObject = <Schema extends z.ZodType>(request: JsonRequest<Schema>): Promise<z.output<Schema>> =>
    requestJson(request, zodOutputFormat(request.schema));

export const generateClaudeJson = (request: JsonRequest<z.ZodType>): Promise<unknown> => requestJson(request, lenientFormat(request.schema));
