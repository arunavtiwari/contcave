import "server-only";

import type { Prisma } from "@prisma/client";

import { gstStateLabel, isValidGstStateCode } from "@/constants/gstStateCodes";
import { type GstinMismatchRow, gstinStateMismatches } from "@/lib/admin/gstinMismatch";
import { legacyGstinProblem, normalizeGstin } from "@/lib/invoice/gstin";
import { decryptOwnerGstProfile } from "@/lib/payment-details";
import { getRegistrationThresholdAlerts } from "@/lib/payout/registrationAlerts";
import { registrationThresholdFor } from "@/lib/payout/registrationThreshold";
import prisma from "@/lib/prismadb";

const nameOf = (user: { name: string | null; email: string | null }) => user.name || user.email || "Owner";

const unset = (field: "gstin" | "pan") => ({ OR: [{ [field]: null }, { [field]: { isSet: false } }, { [field]: "" }] });
const present = (field: "gstin" | "pan") => ({ AND: [{ [field]: { not: null } }, { [field]: { not: "" } }] });

/** GSTINs saved before `gstinStateCode` existed are decrypted at most this many per request, and remembered on this instance. */
const STATE_CODE_DECRYPT_CAP = 20;
const decryptedStateCodes = new Map<string, string | null>();

type GstinFields = { companyName: string | null; companyAddress: string | null; gstin: string | null; gstinIV: string | null; gstinStateCode: string | null };

function decryptedStateCode(details: GstinFields | null) {
    const gstin = normalizeGstin(decryptOwnerGstProfile(details)?.gstin);
    return legacyGstinProblem(gstin) === null ? gstin.slice(0, 2) : null;
}

/** Each owner's GSTIN state code, and how many owners were left unchecked because their row has no stored code and the decrypt cap was reached. */
function gstinStateCodes(owners: Array<{ id: string; paymentDetails: GstinFields | null }>) {
    let decrypts = 0;
    let unchecked = 0;
    const codes = new Map<string, string | null>();
    for (const owner of owners) {
        const details = owner.paymentDetails;
        if (details?.gstinStateCode) {
            codes.set(owner.id, details.gstinStateCode);
            continue;
        }
        const key = `${owner.id}:${details?.gstinIV ?? ""}:${details?.gstin ?? ""}`;
        if (!decryptedStateCodes.has(key)) {
            if (decrypts >= STATE_CODE_DECRYPT_CAP) {
                unchecked += 1;
                continue;
            }
            decrypts += 1;
            decryptedStateCodes.set(key, decryptedStateCode(details));
        }
        codes.set(owner.id, decryptedStateCodes.get(key) ?? null);
    }
    return { codes, unchecked };
}

/** GST owners whose GSTIN state differs from a studio's state, one page at a time, from the GSTIN's stored state code. */
export async function findGstinMismatches(page: { skip: number; take: number }): Promise<{ rows: GstinMismatchRow[]; total: number; unchecked: number }> {
    const owners = await prisma.user.findMany({
        where: { listings: { some: {} }, paymentDetails: { is: present("gstin") as Prisma.PaymentDetailsWhereInput } },
        select: {
            id: true,
            name: true,
            email: true,
            paymentDetails: { select: { companyName: true, companyAddress: true, gstin: true, gstinIV: true, gstinStateCode: true } },
            listings: { select: { id: true, title: true, propertyStateCode: true } },
        },
        orderBy: { name: "asc" },
    });
    const { codes, unchecked } = gstinStateCodes(owners);
    const rows = gstinStateMismatches(owners.map((owner) => ({
        ownerId: owner.id,
        ownerName: nameOf(owner),
        gstinStateCode: codes.get(owner.id) ?? null,
        listings: owner.listings,
    })));
    return { rows: rows.slice(page.skip, page.skip + page.take), total: rows.length, unchecked };
}

const missingPanWhere = {
    role: "OWNER",
    listings: { some: {} },
    paymentDetails: { is: { AND: [unset("gstin"), unset("pan")] } as Prisma.PaymentDetailsWhereInput },
} satisfies Prisma.UserWhereInput;

export type MissingPanRow = { ownerId: string; ownerName: string; email: string; phone: string; studios: number };

/** Non-GST owners (payout details on file, no GSTIN) who haven't given a PAN; read from which columns are set, nothing decrypted. */
export async function findOwnersMissingPan(page: { skip: number; take: number }) {
    const [owners, total] = await Promise.all([
        prisma.user.findMany({
            where: missingPanWhere,
            select: { id: true, name: true, email: true, phone: true, _count: { select: { listings: true } } },
            orderBy: { name: "asc" },
            skip: page.skip,
            take: page.take,
        }),
        prisma.user.count({ where: missingPanWhere }),
    ]);
    const rows: MissingPanRow[] = owners.map((owner) => ({
        ownerId: owner.id,
        ownerName: nameOf(owner),
        email: owner.email ?? "",
        phone: owner.phone ?? "",
        studios: owner._count.listings,
    }));
    return { rows, total };
}

/** Every GSTIN an owner has sold under: the current one on file (decrypted alone) and the seller GSTINs recorded on its V2 bookings. */
export async function ownerSellerGstins(ownerId: string): Promise<string[]> {
    const [details, bookings] = await Promise.all([
        prisma.paymentDetails.findUnique({ where: { userId: ownerId }, select: { companyName: true, companyAddress: true, gstin: true, gstinIV: true } }),
        prisma.reservation.findMany({
            where: { invoiceFlow: "V2", sellerType: "STUDIO", listing: { is: { userId: ownerId } }, sellerGstin: { not: null } },
            distinct: ["sellerGstin"],
            select: { sellerGstin: true },
        }),
    ]);
    const current = decryptOwnerGstProfile(details)?.gstin?.trim().toUpperCase();
    return [...new Set([...(current ? [current] : []), ...bookings.flatMap((booking) => (booking.sellerGstin ? [booking.sellerGstin] : []))])];
}

export type ThresholdAlertRow ={ ownerId: string; ownerName: string; state: string; threshold: number; fyPayouts: number; share: number };

export async function findThresholdAlerts(financialYear: string): Promise<ThresholdAlertRow[]> {
    const alerts = await getRegistrationThresholdAlerts(financialYear);
    return alerts.map((alert) => ({
        ownerId: alert.ownerId,
        ownerName: alert.ownerName,
        state: isValidGstStateCode(alert.stateCode) ? gstStateLabel(alert.stateCode!) : "Not set",
        threshold: alert.threshold ?? registrationThresholdFor(alert.stateCode),
        fyPayouts: alert.fyPayouts,
        share: Math.round((alert.fyPayouts / alert.threshold) * 1000) / 10,
    }));
}
