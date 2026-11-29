import "server-only";

import { revalidateTag, unstable_cache } from "next/cache";

import prisma from "@/lib/prismadb";

const SETTINGS_TAG = "app-settings";
const SETTINGS_CACHE_SECONDS = 60;

export const SPOT_ENABLED_SETTING = "spot.enabled";

const readBooleanSetting = unstable_cache(
    async (key: string) => {
        const row = await prisma.appSetting.findUnique({ where: { key }, select: { value: true } });
        return typeof row?.value === "boolean" ? row.value : null;
    },
    ["app-setting-boolean"],
    { revalidate: SETTINGS_CACHE_SECONDS, tags: [SETTINGS_TAG] }
);

export async function getBooleanSetting(key: string, fallback: boolean): Promise<boolean> {
    return (await readBooleanSetting(key)) ?? fallback;
}

export async function getSettingChange(key: string) {
    const row = await prisma.appSetting.findUnique({ where: { key }, select: { updatedAt: true, updatedById: true } });
    if (!row) return null;
    const editor = row.updatedById
        ? await prisma.user.findUnique({ where: { id: row.updatedById }, select: { name: true, email: true } })
        : null;
    return { updatedAt: row.updatedAt.toISOString(), updatedBy: editor?.name || editor?.email || null };
}

export async function setBooleanSetting(key: string, value: boolean, userId: string) {
    await prisma.$transaction([
        prisma.appSetting.upsert({
            where: { key },
            create: { key, value, updatedById: userId },
            update: { value, updatedById: userId },
        }),
        prisma.auditLog.create({
            data: { userId, action: "SETTING_UPDATED", resource: "AppSetting", resourceId: key, metadata: { value } },
        }),
    ]);
    revalidateTag(SETTINGS_TAG, { expire: 0 });
}
