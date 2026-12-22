import type { Prisma } from "@prisma/client";

import { UserFacingError } from "@/lib/errors";
import type { PackageEquipmentRef } from "@/lib/listing/equipment";
import { listingBaseSchema, persistedMediaUrlSchema } from "@/schemas/listing";

const JSON_FIELD_KEYS = new Set([
    "actualLocation",
    "addons",
    "operationalDays",
    "operationalHours",
    "verifications",
]);

const LISTING_UPDATE_KEYS = new Set(
    Object.keys(listingBaseSchema.shape).filter((key) => key !== "id" && key !== "agreementSignature")
);

export function parseListingUpdateBody(body: Record<string, unknown>): Record<string, unknown> {
    const rawUpdateData = Object.entries(body).reduce<Record<string, unknown>>((acc, [key, value]) => {
        if (LISTING_UPDATE_KEYS.has(key)) acc[key] = value;
        return acc;
    }, {});

    const result = listingBaseSchema.partial().safeParse(rawUpdateData);
    if (!result.success) throw new UserFacingError(result.error.issues[0]?.message || "Invalid listing data");
    const parsed = result.data as Record<string, unknown>;

    return Object.keys(rawUpdateData).reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = parsed[key];
        return acc;
    }, {});
}

function assertPersistedMediaUrl(value: unknown, field: string) {
    if (!persistedMediaUrlSchema.safeParse(value).success) {
        throw new UserFacingError(`${field} must be uploaded before saving the listing`, 400);
    }
}

export function assertPersistedListingMedia(data: Record<string, unknown>) {
    if ("imageSrc" in data) {
        if (!Array.isArray(data.imageSrc)) {
            throw new UserFacingError("Listing images must be uploaded before saving the listing", 400);
        }
        data.imageSrc.forEach((image, index) => assertPersistedMediaUrl(image, `Listing image ${index + 1}`));
    }

    if ("videoSrc" in data && data.videoSrc != null) {
        assertPersistedMediaUrl(data.videoSrc, "Video tour");
    }

    if (Array.isArray(data.sets)) {
        data.sets.forEach((set, setIndex) => {
            if (!set || typeof set !== "object" || Array.isArray(set)) return;
            const images = (set as { images?: unknown }).images;
            if (!Array.isArray(images)) return;
            images.forEach((image, imageIndex) => assertPersistedMediaUrl(image, `Set ${setIndex + 1} image ${imageIndex + 1}`));
        });
    }

    if (Array.isArray(data.addons)) {
        data.addons.forEach((addon, addonIndex) => {
            if (!addon || typeof addon !== "object" || Array.isArray(addon)) return;
            const imageUrl = (addon as { imageUrl?: unknown }).imageUrl;
            if (imageUrl) assertPersistedMediaUrl(imageUrl, `Add-on ${addonIndex + 1} image`);
        });
    }
}

function isFileLike(value: object): boolean {
    const candidate = value as {
        name?: unknown;
        size?: unknown;
        slice?: unknown;
        arrayBuffer?: unknown;
    };

    return (
        typeof candidate.name === "string" &&
        typeof candidate.size === "number" &&
        (typeof candidate.slice === "function" || typeof candidate.arrayBuffer === "function")
    );
}

export function assertOwnedVerificationReferences(value: unknown, userId: string, listingId: string) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const expectedPrefix = `r2-private://users/${userId}/listings/${listingId}/compliance/`;
    const record = value as Record<string, unknown>;
    const documents = Array.isArray(record.documents) ? record.documents : [];
    const agreement = record.agreementPdf && typeof record.agreementPdf === "object" && !Array.isArray(record.agreementPdf)
        ? record.agreementPdf as Record<string, unknown>
        : null;
    if (documents.some((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return true;
        return typeof (item as Record<string, unknown>).storageRef !== "string";
    }) || (agreement && typeof agreement.storageRef !== "string")) {
        throw new UserFacingError("Verification documents must be stored privately before submission", 400);
    }
    const refs = [
        ...documents.map((item) => item && typeof item === "object" && !Array.isArray(item)
            ? (item as Record<string, unknown>).storageRef
            : undefined),
        agreement?.storageRef,
    ].filter((item): item is string => typeof item === "string");

    if (refs.some((ref) => !ref.startsWith(expectedPrefix))) {
        throw new UserFacingError("A verification document does not belong to this listing", 403);
    }
}

export function assertCompletePrivateVerification(value: unknown) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new UserFacingError("Verification documents and a signed agreement are required", 400);
    }
    const record = value as Record<string, unknown>;
    const documents = Array.isArray(record.documents) ? record.documents : [];
    const hasPrivateDocument = documents.some((item) => item
        && typeof item === "object"
        && !Array.isArray(item)
        && typeof (item as Record<string, unknown>).storageRef === "string");
    const agreement = record.agreementPdf && typeof record.agreementPdf === "object" && !Array.isArray(record.agreementPdf)
        ? record.agreementPdf as Record<string, unknown>
        : null;
    if (!hasPrivateDocument || typeof agreement?.storageRef !== "string") {
        throw new UserFacingError("Private verification documents and a signed agreement are required", 400);
    }
}

function toJsonCompatible(value: unknown): unknown {
    if (value == null || typeof value === "string" || typeof value === "boolean") return value;
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "function" || typeof value === "symbol" || typeof value === "bigint" || typeof value === "undefined") {
        return undefined;
    }
    if (Array.isArray(value)) {
        return value.map((item) => {
            const next = toJsonCompatible(item);
            return typeof next === "undefined" ? null : next;
        });
    }
    if (typeof value === "object") {
        if (isFileLike(value)) return undefined;

        return Object.entries(value).reduce<Record<string, unknown>>((acc, [key, item]) => {
            const next = toJsonCompatible(item);
            if (typeof next !== "undefined") acc[key] = next;
            return acc;
        }, {});
    }

    return undefined;
}

export function toNullableJson(value: unknown): Prisma.InputJsonValue | null {
    const next = toJsonCompatible(value);
    return typeof next === "undefined" ? null : next as Prisma.InputJsonValue;
}

export function sanitizeListingJsonFields<T extends Record<string, unknown>>(data: T): T {
    const sanitized = { ...data };

    for (const key of JSON_FIELD_KEYS) {
        if (key in sanitized) {
            sanitized[key as keyof T] = toNullableJson(sanitized[key as keyof T]) as T[keyof T];
        }
    }

    return sanitized;
}

export function isJsonEqual(a: unknown, b: unknown): boolean {
    return JSON.stringify(toJsonCompatible(a)) === JSON.stringify(toJsonCompatible(b));
}

interface PackageCompare {
    title: string;
    description: string | null;
    originalPrice: number;
    offeredPrice: number;
    features: string[];
    durationHours: number;
    requiredSetCount: number | null;
    fixedAddOn: number | null;
    eligibleSetIds: string[];
    includedEquipment?: PackageEquipmentRef[];
    isActive: boolean;
}

interface SetCompare {
    name: string;
    description: string | null;
    images: string[];
    price: number;
    position: number;
    aesthetics: string[];
    setFeatures: string[];
}

export function isPackageEqual(a: PackageCompare, b: PackageCompare): boolean {
    return (
        a.title === b.title &&
        a.originalPrice === b.originalPrice &&
        a.offeredPrice === b.offeredPrice &&
        a.durationHours === b.durationHours &&
        a.requiredSetCount === b.requiredSetCount &&
        a.description === b.description &&
        a.fixedAddOn === b.fixedAddOn &&
        a.isActive === b.isActive &&
        JSON.stringify(a.features) === JSON.stringify(b.features) &&
        JSON.stringify(a.eligibleSetIds) === JSON.stringify(b.eligibleSetIds) &&
        JSON.stringify(a.includedEquipment ?? []) === JSON.stringify(b.includedEquipment ?? [])
    );
}

export function isSetEqual(a: SetCompare, b: SetCompare): boolean {
    return (
        a.name === b.name &&
        a.description === b.description &&
        a.price === b.price &&
        a.position === b.position &&
        JSON.stringify(a.images) === JSON.stringify(b.images) &&
        JSON.stringify(a.aesthetics) === JSON.stringify(b.aesthetics) &&
        JSON.stringify(a.setFeatures) === JSON.stringify(b.setFeatures)
    );
}

