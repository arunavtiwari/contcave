import "server-only";

import type { Prisma } from "@prisma/client";

import { type AdminPageQuery, pageSkip, parseAdminPage } from "@/lib/admin/pagination";
import { type ToolStat, toolStats } from "@/lib/admin/spotToolStats";
import { claudeConfigured } from "@/lib/ai/claude";
import { addUsage, cacheHitRate, emptyUsage, type TokenUsage, usageCostUsd } from "@/lib/ai/pricing";
import { AI_FEATURES, type AiFeature } from "@/lib/ai/usage";
import prisma from "@/lib/prismadb";
import { getBooleanSetting, SPOT_ENABLED_SETTING } from "@/lib/settings/appSettings";
import { DAY_MS } from "@/lib/time";

import type { SpotRange } from "./spotRanges";

type SpotFeatureSpend = { feature: string; label: string; usd: number | null; tokens: TokenUsage };

export type SpotDashboard = {
    days: SpotRange;
    switchedOn: boolean;
    keyConfigured: boolean;
    conversations: number;
    turns: number;
    handoffs: number;
    shortlists: number;
    tools: ToolStat[];
    spend: SpotFeatureSpend[];
    spotUsd: number | null;
    spotCacheHitRate: number | null;
    trackingSince: string | null;
    recentHandoffs: Array<{ id: string; at: string; reason: string | null; channel: string; turns: number }>;
};

type ToolGroup = { _id: string; calls: number; rejections: number; failures: number; totalMs: number };
type UsageGroup = { _id: { feature: string; model: string } } & TokenUsage;

const since = (days: SpotRange) => new Date(Date.now() - days * DAY_MS);
const mongoDate = (date: Date) => ({ $date: date.toISOString() });
const isSpotFeature = (feature: string) => feature.startsWith("spot.");

function spendByFeature(groups: UsageGroup[]): SpotFeatureSpend[] {
    const byFeature = new Map<string, SpotFeatureSpend>();
    for (const group of groups) {
        const { feature, model } = group._id;
        const tokens = { inputTokens: group.inputTokens, outputTokens: group.outputTokens, cacheReadTokens: group.cacheReadTokens, cacheWriteTokens: group.cacheWriteTokens };
        const cost = usageCostUsd(model, tokens);
        const current = byFeature.get(feature) ?? { feature, label: AI_FEATURES[feature as AiFeature] ?? feature, usd: 0, tokens: emptyUsage() };
        byFeature.set(feature, {
            ...current,
            usd: current.usd === null || cost === null ? null : current.usd + cost,
            tokens: addUsage(current.tokens, tokens),
        });
    }
    return [...byFeature.values()].sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0));
}

export async function getSpotDashboard(days: SpotRange, handoffPage: AdminPageQuery = parseAdminPage({})): Promise<SpotDashboard> {
    const from = since(days);
    const created = { createdAt: { gte: from } };
    const active = { lastMessageAt: { gte: from } } satisfies Prisma.SpotConversationWhereInput;
    const handedOff = { ...active, status: "HANDED_OFF" } satisfies Prisma.SpotConversationWhereInput;
    const [switchedOn, conversations, handoffs, shortlists, toolGroups, usageGroups, firstUsage, recentHandoffs] = await Promise.all([
        getBooleanSetting(SPOT_ENABLED_SETTING, true),
        prisma.spotConversation.aggregate({ where: active, _count: { _all: true }, _sum: { turnCount: true } }),
        prisma.spotConversation.count({ where: handedOff }),
        prisma.spotShortlist.count({ where: created }),
        prisma.spotToolCall.aggregateRaw({
            pipeline: [
                { $match: { createdAt: { $gte: mongoDate(from) } } },
                {
                    $group: {
                        _id: "$tool",
                        calls: { $sum: 1 },
                        rejections: { $sum: { $cond: [{ $eq: ["$rejected", true] }, 1, 0] } },
                        failures: { $sum: { $cond: [{ $or: ["$ok", { $eq: ["$rejected", true] }] }, 0, 1] } },
                        totalMs: { $sum: "$ms" },
                    },
                },
            ],
        }),
        prisma.aiUsageEvent.aggregateRaw({
            pipeline: [
                { $match: { createdAt: { $gte: mongoDate(from) } } },
                {
                    $group: {
                        _id: { feature: "$feature", model: "$model" },
                        inputTokens: { $sum: "$inputTokens" },
                        outputTokens: { $sum: "$outputTokens" },
                        cacheReadTokens: { $sum: "$cacheReadTokens" },
                        cacheWriteTokens: { $sum: "$cacheWriteTokens" },
                    },
                },
            ],
        }),
        prisma.aiUsageEvent.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
        prisma.spotConversation.findMany({
            where: handedOff,
            orderBy: { lastMessageAt: "desc" },
            skip: pageSkip(handoffPage),
            take: handoffPage.pageSize,
            select: { id: true, lastMessageAt: true, handoffReason: true, channel: true, turnCount: true },
        }),
    ]);

    const tools = toolStats((toolGroups as unknown as ToolGroup[]).map((group) => ({ tool: group._id, calls: group.calls, rejections: group.rejections, failures: group.failures, totalMs: group.totalMs })));
    const spend = spendByFeature(usageGroups as unknown as UsageGroup[]);
    const spotSpend = spend.filter((row) => isSpotFeature(row.feature));
    const spotTokens = spotSpend.reduce((total, row) => addUsage(total, row.tokens), emptyUsage());

    return {
        days,
        switchedOn,
        keyConfigured: claudeConfigured(),
        conversations: conversations._count._all,
        turns: conversations._sum.turnCount ?? 0,
        handoffs,
        shortlists,
        tools,
        spend,
        spotUsd: spotSpend.some((row) => row.usd === null) ? null : spotSpend.reduce((sum, row) => sum + (row.usd ?? 0), 0),
        spotCacheHitRate: cacheHitRate(spotTokens),
        trackingSince: firstUsage?.createdAt.toISOString() ?? null,
        recentHandoffs: recentHandoffs.map((row) => ({
            id: row.id,
            at: row.lastMessageAt.toISOString(),
            reason: row.handoffReason,
            channel: row.channel,
            turns: row.turnCount,
        })),
    };
}
