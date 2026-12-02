import "server-only";

import { cleanTcsGstins, readTcsGstins, TCS_GSTINS_SETTING, tcsGstinStateRows } from "@/lib/admin/tcsGstins";
import prisma from "@/lib/prismadb";

export async function getTcsGstins(): Promise<Record<string, string>> {
    const row = await prisma.appSetting.findUnique({ where: { key: TCS_GSTINS_SETTING }, select: { value: true } });
    return readTcsGstins(row?.value);
}

/**
 * The states ContCave may need a TCS registration in: every studio's state and every state a GST studio's GSTIN is
 * registered in (its stored state code, so nothing is decrypted), each with the GSTIN on file.
 */
export async function tcsGstinStates() {
    const [gstins, listings, gstStudios] = await Promise.all([
        getTcsGstins(),
        prisma.listing.findMany({ where: { propertyStateCode: { not: null } }, distinct: ["propertyStateCode"], select: { propertyStateCode: true } }),
        prisma.paymentDetails.findMany({
            where: { gstinStateCode: { not: null }, AND: [{ gstin: { not: null } }, { gstin: { not: "" } }], user: { is: { listings: { some: {} } } } },
            distinct: ["gstinStateCode"],
            select: { gstinStateCode: true },
        }),
    ]);
    return tcsGstinStateRows(gstins, [...listings.map((listing) => listing.propertyStateCode), ...gstStudios.map((details) => details.gstinStateCode)]);
}

export async function saveTcsGstins(entries: Record<string, string>, userId: string) {
    const value = cleanTcsGstins(entries);
    await prisma.$transaction([
        prisma.appSetting.upsert({
            where: { key: TCS_GSTINS_SETTING },
            create: { key: TCS_GSTINS_SETTING, value, updatedById: userId },
            update: { value, updatedById: userId },
        }),
        prisma.auditLog.create({
            data: { userId, action: "SETTING_UPDATED", resource: "AppSetting", resourceId: TCS_GSTINS_SETTING, metadata: { value } },
        }),
    ]);
    return value;
}
