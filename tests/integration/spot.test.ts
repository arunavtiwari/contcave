import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getSpotDashboard } from "@/lib/admin/spotDashboard";
import { recordAiUsage } from "@/lib/ai/usage";
import { setBooleanSetting, SPOT_ENABLED_SETTING } from "@/lib/settings/appSettings";
import { spotEnabled } from "@/lib/spot/config";

import { prisma, qaEmail, qaPhone } from "../support/db";
import { trackCreated } from "../support/run-state";

const { revalidateTag } = vi.hoisted(() => ({ revalidateTag: vi.fn() }));
vi.mock("next/cache", () => ({ unstable_cache: <T>(fn: T) => fn, revalidateTag }));

let adminId = "";
let previousSetting: Awaited<ReturnType<typeof prisma.appSetting.findUnique>> = null;
const previousKey = process.env.ANTHROPIC_API_KEY;
const usageEventIds: string[] = [];

beforeAll(async () => {
    process.env.ANTHROPIC_API_KEY = previousKey || "qa-test-key-not-used-for-calls";
    previousSetting = await prisma.appSetting.findUnique({ where: { key: SPOT_ENABLED_SETTING } });
    const admin = await prisma.user.create({
        data: { name: "QA Spot admin", email: qaEmail("owner", `spot-admin-${Date.now()}`), phone: qaPhone("owner"), role: "ADMIN" },
    });
    trackCreated("user", admin.id);
    adminId = admin.id;
});

afterAll(async () => {
    if (previousSetting) {
        await prisma.appSetting.update({ where: { key: SPOT_ENABLED_SETTING }, data: { value: previousSetting.value as boolean, updatedById: previousSetting.updatedById } });
    } else {
        await prisma.appSetting.deleteMany({ where: { key: SPOT_ENABLED_SETTING } });
    }
    await prisma.auditLog.deleteMany({ where: { userId: adminId, resource: "AppSetting" } });
    await prisma.aiUsageEvent.deleteMany({ where: { id: { in: usageEventIds } } });
    process.env.ANTHROPIC_API_KEY = previousKey;
});

describe("Spot switch", () => {
    it("turns Spot off and on from the database, audit-logs each change and clears the cache", async () => {
        await setBooleanSetting(SPOT_ENABLED_SETTING, false, adminId);
        expect(await spotEnabled()).toBe(false);

        await setBooleanSetting(SPOT_ENABLED_SETTING, true, adminId);
        expect(await spotEnabled()).toBe(true);

        const audits = await prisma.auditLog.findMany({ where: { userId: adminId, resource: "AppSetting", resourceId: SPOT_ENABLED_SETTING }, orderBy: { createdAt: "asc" } });
        expect(audits.map((audit) => (audit.metadata as { value: boolean }).value)).toEqual([false, true]);
        expect(revalidateTag).toHaveBeenCalledTimes(2);

        const dashboard = await getSpotDashboard(7);
        expect(dashboard.switchedOn).toBe(true);
        expect(dashboard.lastChange?.updatedBy).toBe("QA Spot admin");
    });

    it("stays off without an Anthropic key whatever the switch says", async () => {
        delete process.env.ANTHROPIC_API_KEY;
        expect(await spotEnabled()).toBe(false);
        process.env.ANTHROPIC_API_KEY = previousKey || "qa-test-key-not-used-for-calls";
    });
});

describe("AI usage log", () => {
    it("records each request's tokens and prices them on the dashboard", async () => {
        const before = await getSpotDashboard(7);
        const chatTokens = { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 2_000_000, cacheWriteTokens: 400_000 };
        await recordAiUsage({ feature: "spot.chat", model: "claude-haiku-5-5", usage: chatTokens });
        await recordAiUsage({ feature: "spot.plan", model: "claude-haiku-5-5", usage: { inputTokens: 500_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 } });
        const events = await prisma.aiUsageEvent.findMany({ where: { inputTokens: { in: [1_000_000, 500_000] }, feature: { in: ["spot.chat", "spot.plan"] } }, select: { id: true } });
        usageEventIds.push(...events.map((event) => event.id));

        const after = await getSpotDashboard(7);
        const added = (after.spotUsd ?? 0) - (before.spotUsd ?? 0);
        expect(added).toBeCloseTo(0.1 + 0.05 + 0.02 + 0.05 + 0.05, 8);
        expect(after.spend.find((row) => row.feature === "spot.chat")?.label).toBe("Spot chat");
        expect(after.trackingSince).not.toBeNull();
    });
});
