import "server-only";

import { z } from "zod";

import { generateClaudeObject } from "@/lib/ai/claude";

import { PLANNER_MAX_TOKENS, PLANNER_TIMEOUT_MS } from "./config";
import { PLANNER_SYSTEM } from "./prompts";
import type { SpotBrief, SpotCard } from "./types";

type PlanCard = Extract<SpotCard, { type: "plan" }>;

const line = z.string().trim().min(1).max(140);

const planSchema = z.object({
    title: z.string().trim().min(1).max(80),
    schedule: z.array(z.object({ time: z.string().trim().min(1).max(30), what: line })).min(3).max(10),
    shots: z.array(line).min(3).max(12),
    checklist: z.array(line).min(3).max(12),
    budget_split: z.array(z.object({ label: z.string().trim().min(1).max(40), percent: z.number().min(0).max(100) })).max(8),
});

export function splitBudget(total: number, split: { label: string; percent: number }[]): { label: string; amount: number }[] {
    const lines = split.filter((entry) => entry.percent > 0);
    const weight = lines.reduce((sum, entry) => sum + entry.percent, 0);
    if (total <= 0 || weight <= 0) return [];
    const exact = lines.map((entry) => (total * entry.percent) / weight);
    const amounts = exact.map((share) => Math.floor(share / BUDGET_STEP) * BUDGET_STEP);
    let left = total - amounts.reduce((sum, amount) => sum + amount, 0);
    const byRemainder = exact.map((share, index) => ({ index, remainder: share - amounts[index] })).sort((a, b) => b.remainder - a.remainder);
    for (const { index } of byRemainder) {
        if (left < BUDGET_STEP) break;
        amounts[index] += BUDGET_STEP;
        left -= BUDGET_STEP;
    }
    amounts[byRemainder[0].index] += left;
    return lines.map((entry, index) => ({ label: entry.label, amount: amounts[index] }));
}

const BUDGET_STEP = 100;

export async function draftPlan(brief: SpotBrief, conversationId: string, signal?: AbortSignal): Promise<PlanCard> {
    const plan = await generateClaudeObject({
        feature: "spot.plan",
        conversationId,
        label: "Spot plan",
        system: PLANNER_SYSTEM,
        input: JSON.stringify(brief),
        schema: planSchema,
        timeoutMs: PLANNER_TIMEOUT_MS,
        maxTokens: PLANNER_MAX_TOKENS,
        signal,
    });

    return {
        type: "plan",
        title: plan.title,
        schedule: plan.schedule,
        shots: plan.shots,
        checklist: plan.checklist,
        budget: brief.budgetTotal ? splitBudget(brief.budgetTotal, plan.budget_split) : [],
        budgetTotal: brief.budgetTotal ?? null,
    };
}
