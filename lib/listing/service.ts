import { AdditionalSetPricingType, Prisma } from "@prisma/client";
import { formatInTimeZone } from "date-fns-tz";

import { TIME_SLOTS } from "@/constants/timeSlots";
import { loadDayAvailabilities } from "@/lib/availability";
import { addDaysToDateKey, BOOKING_HORIZON_DAYS, isBookable, istDateKey } from "@/lib/booking/dayAvailability";
import { UserFacingError } from "@/lib/errors";
import type { LatLng } from "@/lib/geo";
import {
    type EquipmentItem,
    hasLightsIncluded,
    type ListingAccess,
    normalizeAccessInput,
    normalizeEquipmentInput,
    type PackageEquipmentRef,
    validPackageEquipment,
} from "@/lib/listing/equipment";
import { findShootPurpose } from "@/lib/listing/shootPurposes";
import prisma from "@/lib/prismadb";
import { parseReservationEndTimeForDate } from "@/lib/reservation/time";
import { isRichTextEmpty } from "@/lib/richText";
import { queueSearchReindex } from "@/lib/search/reindex";
import { generateUniqueSlug } from "@/lib/slug";
import { dispatchMediaDeletion } from "@/lib/storage/mediaDeletion";
import { slugify } from "@/lib/strings";
import { sanitizeStringList } from "@/lib/strings";
import { normaliseUseCase } from "@/lib/taxonomy";
import {
    hasActivePackage,
    listingBaseSchema,
    listingSchema,
    persistedMediaUrlSchema,
    SETS_REQUIRE_PACKAGE_MESSAGE,
    type StudioFeedFilters,
    studioFeedSearchParamsSchema,
} from "@/schemas/listing";
import { Addon } from "@/types/addon";
import { ActualLocation, FullListing, ListingBlockData, type StudioFeedItem, type StudioFeedPage } from "@/types/listing";

import { DEFAULT_BROWSE_SORT } from "./browseSort";
import {
    buildFeedPipeline,
    cursorFromRow,
    decodeFeedCursor,
    distanceKmOf,
    encodeFeedCursor,
    FEED_PAGE_SIZE,
    feedCandidatePipeline,
    feedCountPipeline,
    type FeedCursor,
    type FeedRow,
    type FeedSortContext,
    hydratableListingFilter,
    nearestKmOf,
    readRawId,
    toStudioFeedItem,
} from "./feedQuery";
import { resolveListingLocation } from "./location";
import { collectListingMediaRefs, ListingMediaSource, orphanedListingMediaRefs } from "./media";
import { slugHistory } from "./utils";

type ListingWithRelations = Prisma.ListingGetPayload<{
    include: {
        user: true;
        packages: true;
        sets: true;
        blocks: true;
    };
}>;

type ValidatedListingInput = ReturnType<typeof listingSchema.parse>;

type RawListingId = { _id?: string | { $oid?: unknown } };

const SEARCH_CANDIDATE_SELECT = {
    id: true,
    slug: true,
    title: true,
    imageSrc: true,
    locationValue: true,
    listingType: true,
    category: true,
    price: true,
    hasSets: true,
    additionalSetPricingType: true,
    type: true,
    venueTypes: true,
    aesthetics: true,
    setFeatures: true,
    amenities: true,
    otherAmenities: true,
    maximumPax: true,
    minimumBookingHours: true,
    instantBooking: true,
    avgReviewRating: true,
    carpetArea: true,
    locationPoint: true,
    priceRangeMin: true,
    priceRangeMax: true,
    mediaPurgedAt: true,
    sets: {
        select: { id: true, name: true, price: true, position: true, aesthetics: true, setFeatures: true },
        orderBy: [{ price: "asc" }, { position: "asc" }],
    },
    packages: {
        where: { isActive: true },
        select: {
            id: true,
            title: true,
            description: true,
            originalPrice: true,
            offeredPrice: true,
            features: true,
            durationHours: true,
            requiredSetCount: true,
            fixedAddOn: true,
            eligibleSetIds: true,
            isActive: true,
        },
    },
} satisfies Prisma.ListingSelect;

export type SearchCandidateRecord = Awaited<ReturnType<typeof ListingService.getSearchCandidates>>[number];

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

function parseListingUpdateBody(body: Record<string, unknown>): Record<string, unknown> {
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

function assertPersistedListingMedia(data: Record<string, unknown>) {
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

function assertOwnedVerificationReferences(value: unknown, userId: string, listingId: string) {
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

function assertCompletePrivateVerification(value: unknown) {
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

function getOperatingWindowHours(value: unknown): number | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const hours = value as { start?: unknown; end?: unknown };
    if (typeof hours.start !== "string" || typeof hours.end !== "string") return null;
    const start = TIME_SLOTS.indexOf(hours.start);
    const end = TIME_SLOTS.lastIndexOf(hours.end);
    return start >= 0 && end > start ? (end - start) / 2 : null;
}

export async function assertDefaultAmenitiesExist(value: unknown) {
    const ids = sanitizeStringList(value);
    if (ids.some((id) => !/^[a-f\d]{24}$/i.test(id))) {
        throw new UserFacingError("One or more selected default amenities are invalid");
    }
    if (ids.length === 0) return ids;
    const existing = await prisma.amenities.findMany({
        where: { id: { in: ids } },
        select: { id: true },
    });
    if (existing.length !== ids.length) {
        throw new UserFacingError("One or more selected default amenities no longer exist", 409);
    }
    return ids;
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

function toNullableJson(value: unknown): Prisma.InputJsonValue | null {
    const next = toJsonCompatible(value);
    return typeof next === "undefined" ? null : next as Prisma.InputJsonValue;
}

function sanitizeListingJsonFields<T extends Record<string, unknown>>(data: T): T {
    const sanitized = { ...data };

    for (const key of JSON_FIELD_KEYS) {
        if (key in sanitized) {
            sanitized[key as keyof T] = toNullableJson(sanitized[key as keyof T]) as T[keyof T];
        }
    }

    return sanitized;
}

function isJsonEqual(a: unknown, b: unknown): boolean {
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

function isPackageEqual(a: PackageCompare, b: PackageCompare): boolean {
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

function isSetEqual(a: SetCompare, b: SetCompare): boolean {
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

function shuffleCopy<T>(items: readonly T[]): T[] {
    const shuffled = [...items];
    for (let index = shuffled.length - 1; index > 0; index--) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
    }
    return shuffled;
}

function sanitizePublicLocation(value: unknown): ActualLocation | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const location = value as Record<string, unknown>;
    const latlng = Array.isArray(location.latlng) && location.latlng.length === 2
        ? location.latlng.map(Number)
        : null;
    if (!latlng || !latlng.every(Number.isFinite)) return null;

    const publicText = (key: string) => {
        const field = location[key];
        return typeof field === "string" && field.trim() ? field.trim() : undefined;
    };
    return {
        latlng: [latlng[0], latlng[1]],
        label: publicText("label"),
        region: publicText("region"),
        value: publicText("value"),
        country: publicText("country"),
        state: publicText("state"),
    };
}

export class ListingService {
    static async getHydratableListingIds(
        params: { active?: boolean; status?: string; listingType?: "STANDARD" | "CURATED" } = { active: true },
        ids?: string[],
    ): Promise<string[]> {
        const filter = hydratableListingFilter(params);
        const rawListings = await prisma.listing.findRaw({
            filter: (ids ? { $and: [filter, { _id: { $in: ids.map((id) => ({ $oid: id })) } }] } : filter) as Prisma.InputJsonObject,
            options: { projection: { _id: 1 } },
        }) as unknown as RawListingId[];

        return rawListings
            .map(readRawId)
            .filter((id): id is string => !!id);
    }

    /**
     * The admin review screen needs one page of ids plus the per-status tallies for *both*
     * listing types, to label the Verified/Curated tabs. Running that as three separate
     * aggregations meant scanning the collection three times per request; a single grouped
     * pass over the same match produces every tally, with the page rows alongside it.
     */
    static async getHydratableListingReviewFacets(params: {
        page: number;
        pageSize: number;
        status?: string;
        listingType: "STANDARD" | "CURATED";
        /** Matches the listing name, or the owner's name or email. */
        search?: string;
        /** Exact city (Listing.locationValue), case-insensitive. */
        city?: string;
    }): Promise<{
        ids: string[];
        total: number;
        statusCounts: Record<"STANDARD" | "CURATED", Record<string, number>>;
    }> {
        const page = Number.isFinite(params.page)
            ? Math.max(1, Math.floor(params.page))
            : 1;
        const pageSize = Number.isFinite(params.pageSize)
            ? Math.min(100, Math.max(1, Math.floor(params.pageSize)))
            : 20;
        const rowFilter = hydratableListingFilter({
            ...(params.status ? { status: params.status } : {}),
            listingType: params.listingType,
        });
        // Same hydratability rules, but across both listing types so one pass can tally both.
        const baseCountFilter = hydratableListingFilter({});

        // Search and city narrow both the rows and the tab counts, so the counts match what's shown.
        const narrowing: Record<string, unknown>[] = [];
        const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const city = params.city?.trim();
        if (city) {
            narrowing.push({ locationValue: { $regex: `^${escapeRegex(city)}$`, $options: "i" } });
        }
        const search = params.search?.trim().slice(0, 100);
        if (search) {
            // Raw query with an escaped pattern: Prisma's `contains` on MongoDB passes the text
            // through as a regex, so input like "([" would fail the query.
            const pattern = { $regex: escapeRegex(search), $options: "i" };
            const owners = await prisma.user.findRaw({
                filter: { $or: [{ name: pattern }, { email: pattern }] },
                options: { projection: { _id: 1 }, limit: 500 },
            }) as unknown as RawListingId[];
            const ownerIds = owners.map(readRawId).filter((id): id is string => !!id);
            narrowing.push({
                $or: [
                    { title: pattern },
                    ...(ownerIds.length > 0 ? [{ userId: { $in: ownerIds.map((id) => ({ $oid: id })) } }] : []),
                ],
            });
        }
        const countFilter = narrowing.length > 0 ? { $and: [baseCountFilter, ...narrowing] } : baseCountFilter;

        const result = await prisma.listing.aggregateRaw({
            pipeline: [
                { $match: countFilter },
                {
                    $facet: {
                        rows: [
                            { $match: rowFilter },
                            { $sort: { createdAt: -1 } },
                            { $skip: (page - 1) * pageSize },
                            { $limit: pageSize },
                            { $project: { _id: 1 } },
                        ],
                        pageTotal: [{ $match: rowFilter }, { $count: "total" }],
                        counts: [
                            {
                                $group: {
                                    _id: {
                                        listingType: {
                                            $cond: [{ $eq: ["$listingType", "CURATED"] }, "CURATED", "STANDARD"],
                                        },
                                        status: "$status",
                                    },
                                    total: { $sum: 1 },
                                },
                            },
                        ],
                    },
                },
            ] as unknown as Prisma.InputJsonValue[],
        }) as unknown as Array<{
            rows?: RawListingId[];
            pageTotal?: Array<{ total?: number }>;
            counts?: Array<{ _id?: { listingType?: string; status?: string }; total?: number }>;
        }>;

        const facet = result[0] || {};
        const statusCounts: Record<"STANDARD" | "CURATED", Record<string, number>> = {
            STANDARD: {},
            CURATED: {},
        };
        for (const item of facet.counts || []) {
            const listingType = item._id?.listingType === "CURATED" ? "CURATED" : "STANDARD";
            const status = item._id?.status;
            if (typeof status === "string" && typeof item.total === "number") {
                statusCounts[listingType][status] = item.total;
            }
        }

        return {
            ids: (facet.rows || [])
                .map(readRawId)
                .filter((id): id is string => !!id),
            total: facet.pageTotal?.[0]?.total ?? 0,
            statusCounts,
        };
    }

    static async createListing(userId: string, body: Record<string, unknown>, allowCurated = false): Promise<FullListing> {
        const result = listingSchema.safeParse(body);
        if (!result.success) throw new UserFacingError(result.error.issues[0]?.message || "Invalid listing data");
        const validated = result.data;
        assertPersistedListingMedia(validated as Record<string, unknown>);

        try {
            return await this.persistNewListing(userId, validated, allowCurated);
        } catch (error) {
            await this.discardUnreferencedMedia(userId, validated.id, validated as ListingMediaSource);
            throw error;
        }
    }

    private static async persistNewListing(
        userId: string,
        validated: ValidatedListingInput,
        allowCurated: boolean
    ): Promise<FullListing> {
        const {
            id,
            listingType,
            title, description, imageSrc, category, locationValue, actualLocation, propertyStateCode,
            price, amenities, otherAmenities, addons, carpetArea, operationalDays,
            operationalHours, minimumBookingHours, maximumPax, instantBooking, type,
            venueTypes, aesthetics, setFeatures,
            verifications, customTerms, packages,
            hasSets, setsHaveSamePrice, unifiedSetPrice, additionalSetPricingType, sets,
            terms, slug,
            priceRangeMin, priceRangeMax, mapsUrl, websiteUrl, instagramHandle, contactEmail,
            videoSrc, equipmentPolicy, equipment, access, extraHourPrice,
        } = validated;
        const normalizedEquipment = normalizeEquipmentInput(equipment as EquipmentItem[] | undefined);
        const normalizedAccess = normalizeAccessInput(access as ListingAccess | null | undefined);
        const hasEquipmentDetails = Boolean(equipmentPolicy) || normalizedEquipment.length > 0;
        const detailsConfirmedBy = allowCurated ? "ops" : "owner";

        if (listingType === "CURATED" && !allowCurated) {
            throw new UserFacingError("Only administrators can create curated listings");
        }

        const trimmedTitle = title.trim();
        const trimmedDescription = description.trim();

        // 2. Normalization
        const priceValue = Math.round(Number(price) || 0);
        const location = resolveListingLocation(actualLocation ?? null);
        const newSlug = await generateUniqueSlug(slug || trimmedTitle);
        const finalAddons = toNullableJson(addons);
        const finalOperationalDays = toNullableJson(operationalDays);
        const finalOperationalHours = toNullableJson(operationalHours);
        const defaultAmenityIds = await assertDefaultAmenitiesExist(amenities);
        assertOwnedVerificationReferences(verifications, userId, id || "");
        if (listingType === "STANDARD") assertCompletePrivateVerification(verifications);
        const finalVerifications = toNullableJson(verifications);

        // 3. Atomic Transaction
        const createdListing = await prisma.$transaction(async (tx) => {
            const listing = await tx.listing.create({
                data: {
                    ...(id ? { id } : {}),
                    slug: newSlug,
                    title: trimmedTitle,
                    description: trimmedDescription,
                    imageSrc: Array.isArray(imageSrc) ? imageSrc.map((img: unknown) => String(img).trim()) : [],
                    category: String(category || "").trim(),
                    locationValue: String(locationValue || "").trim(),
                    actualLocation: toNullableJson(location.actualLocation),
                    ...(location.locationPoint ? { locationPoint: location.locationPoint } : {}),
                    propertyStateCode: propertyStateCode || location.propertyStateCode,
                    price: priceValue,
                    user: { connect: { id: userId } },
                    amenities: defaultAmenityIds,
                    otherAmenities: sanitizeStringList(otherAmenities),
                    addons: finalAddons,
                    carpetArea: carpetArea,
                    operationalDays: finalOperationalDays,
                    operationalHours: finalOperationalHours,
                    minimumBookingHours: minimumBookingHours,
                    maximumPax: maximumPax,
                    instantBooking: Boolean(instantBooking),
                    type: Array.isArray(type) ? type.map(t => String(t)) : [],
                    venueTypes: Array.isArray(venueTypes) ? venueTypes.map(v => String(v)) : [],
                    aesthetics: Array.isArray(aesthetics) ? aesthetics.map(a => String(a)) : [],
                    setFeatures: Array.isArray(setFeatures) ? setFeatures.map(f => String(f)) : [],
                    verifications: finalVerifications,
                    terms: Boolean(terms),
                    listingType: (listingType as "STANDARD" | "CURATED") ?? "STANDARD",
                    priceRangeMin: priceRangeMin ?? null,
                    priceRangeMax: priceRangeMax ?? null,
                    mapsUrl: mapsUrl || null,
                    websiteUrl: websiteUrl || null,
                    instagramHandle: instagramHandle || null,
                    contactEmail: contactEmail || null,
                    status: "PENDING",
                    active: false,
                    hasSets: Boolean(hasSets),
                    setsHaveSamePrice: Boolean(setsHaveSamePrice),
                    unifiedSetPrice: setsHaveSamePrice ? Math.round(Number(unifiedSetPrice)) : null,
                    additionalSetPricingType: additionalSetPricingType as AdditionalSetPricingType || null,
                    customTerms: isRichTextEmpty(customTerms as string) ? null : String(customTerms).trim(),
                    videoSrc: videoSrc || null,
                    extraHourPrice: listingType === "CURATED" ? null : extraHourPrice ?? null,
                    equipmentPolicy: equipmentPolicy ?? null,
                    equipment: { set: normalizedEquipment },
                    access: { set: normalizedAccess },
                    detailsStatus: {
                        set: {
                            equipment: hasEquipmentDetails ? "confirmed" : "missing",
                            access: normalizedAccess ? "confirmed" : "missing",
                            confirmedAt: hasEquipmentDetails || normalizedAccess ? new Date() : null,
                            confirmedBy: hasEquipmentDetails || normalizedAccess ? detailsConfirmedBy : null,
                        },
                    },
                },
            });

            // Handle Sets
            if (hasSets && Array.isArray(sets) && sets.length > 0) {
                const setData = sets.map((s: unknown, index: number) => {
                    const set = s as { name?: string; description?: string; images?: string[]; price?: number; position?: number; id?: string; aesthetics?: string[]; setFeatures?: string[] };
                    return {
                        ...(set.id ? { id: set.id } : {}),
                        name: String(set.name || "").trim(),
                        description: set.description ? String(set.description).trim().slice(0, 2000) : null,
                        images: Array.isArray(set.images) ? set.images.filter((img: unknown) => typeof img === "string" && !img.startsWith("blob:")) : [],
                        price: Math.round(Number(set.price) || 0),
                        position: typeof set.position === "number" ? Math.round(set.position) : index,
                        aesthetics: Array.isArray(set.aesthetics) ? set.aesthetics.map(String) : [],
                        setFeatures: Array.isArray(set.setFeatures) ? set.setFeatures.map(String) : [],
                        listingId: listing.id,
                    };
                });
                await tx.listingSet.createMany({ data: setData });
            }

            // Handle Packages
            if (Array.isArray(packages) && packages.length > 0) {
                const createdSets = await tx.listingSet.findMany({
                    where: { listingId: listing.id },
                    select: { id: true },
                });
                const createdSetIds = new Set(createdSets.map((set) => set.id));

                const packageData = packages.map((pkg: unknown) => {
                    const p = pkg as { title?: string; description?: string; originalPrice?: number; offeredPrice?: number; features?: string[]; durationHours?: number; requiredSetCount?: number; fixedAddOn?: number; eligibleSetIds?: string[]; isActive?: boolean; id?: string };
                    const eligibleSetIds = hasSets && Array.isArray(p.eligibleSetIds)
                        ? p.eligibleSetIds.map(String)
                        : [];
                    if (eligibleSetIds.some((setId) => !createdSetIds.has(setId))) {
                        throw new UserFacingError("A package references a set outside this listing");
                    }

                    return {
                        title: String(p.title || "").trim(),
                        description: p.description ? String(p.description).trim().slice(0, 500) : null,
                        originalPrice: Math.round(Number(p.originalPrice) || 0),
                        offeredPrice: Math.round(Number(p.offeredPrice) || 0),
                        features: Array.isArray(p.features) ? p.features.map((f: unknown) => String(f).trim()) : [],
                        durationHours: Math.round(Number(p.durationHours) || 0),
                        requiredSetCount: hasSets && p.requiredSetCount ? Math.max(1, Number(p.requiredSetCount) || 1) : null,
                        fixedAddOn: p.fixedAddOn != null ? Math.max(0, Number(p.fixedAddOn)) : null,
                        eligibleSetIds: hasSets ? eligibleSetIds : [],
                        includedEquipment: validPackageEquipment(
                            (p as { includedEquipment?: PackageEquipmentRef[] }).includedEquipment,
                            normalizedEquipment
                        ),
                        isActive: p.isActive !== false,
                        listingId: listing.id,
                    };
                });
                await tx.package.createMany({ data: packageData });
            }

            return await tx.listing.findUnique({
                where: { id: listing.id },
                include: {
                    packages: true,
                    sets: { orderBy: [{ price: "asc" }, { position: "asc" }] },
                    blocks: true,
                    user: true,
                },
            });
        });

        if (!createdListing) throw new Error("Listing creation failed");
        const normalizedListing = this.normalizeListingWithRelations(createdListing as ListingWithRelations, true);
        if (!normalizedListing) throw new Error("Listing creation returned incomplete data");
        return normalizedListing;
    }

    static async updateListing(userId: string, listingId: string, body: Record<string, unknown>, allowAdmin = false): Promise<FullListing> {
        const validated = parseListingUpdateBody(body);
        assertPersistedListingMedia(validated);

        try {
            return await this.persistListingUpdate(userId, listingId, validated, allowAdmin);
        } catch (error) {
            await this.discardUnreferencedMedia(userId, listingId, validated as ListingMediaSource);
            throw error;
        }
    }

    private static async persistListingUpdate(
        userId: string,
        listingId: string,
        validated: Record<string, unknown>,
        allowAdmin: boolean
    ): Promise<FullListing> {
        const { packages, sets: validatedSets, ...listingData } = validated;
        let sets = validatedSets;

        // 1. Fetch listing for permission and comparison
        const existingListing = await prisma.listing.findUnique({
            where: { id: listingId },
        });
        if (!existingListing) throw new UserFacingError("Listing not found", 404);
        if (existingListing.userId !== userId && !allowAdmin) throw new UserFacingError("Permission denied", 403);
        if (existingListing.archivedAt) throw new UserFacingError("Archived listings cannot be edited", 409);
        if ("verifications" in listingData) {
            assertOwnedVerificationReferences(listingData.verifications, existingListing.userId, listingId);
        }
        const nextListingType = listingData.listingType ?? existingListing.listingType;
        if (!allowAdmin && nextListingType === "CURATED") {
            throw new UserFacingError("Only administrators can manage curated listings");
        }
        if ("contcaveNote" in listingData) {
            if (!allowAdmin) throw new UserFacingError("Only ContCave can edit the note from ContCave", 403);
            listingData.contcaveNote = listingData.contcaveNote || null;
        }
        const nextPrice = listingData.price ?? existingListing.price;
        if ("extraHourPrice" in listingData && nextListingType !== "CURATED" && listingData.extraHourPrice == null) {
            throw new UserFacingError("Extra hour rate is required");
        }
        const nextPriceRangeMin = "priceRangeMin" in listingData ? listingData.priceRangeMin : existingListing.priceRangeMin;
        const nextPriceRangeMax = "priceRangeMax" in listingData ? listingData.priceRangeMax : existingListing.priceRangeMax;
        if (nextPriceRangeMin != null && nextPriceRangeMax != null && Number(nextPriceRangeMin) > Number(nextPriceRangeMax)) {
            throw new UserFacingError("Minimum price cannot exceed maximum price");
        }
        if (nextListingType === "STANDARD" && Number(nextPrice) < 1) {
            throw new UserFacingError("Price must be at least ₹1 for standard listings");
        }
        if (listingData.hasSets === false && existingListing.hasSets && !Array.isArray(sets)) {
            sets = [];
        }

        // 2. Normalization
        if (listingData.description && isRichTextEmpty(listingData.description as string)) throw new UserFacingError("Description cannot be empty");

        if (listingData.unifiedSetPrice != null) listingData.unifiedSetPrice = Math.round(Number(listingData.unifiedSetPrice));
        if (listingData.price != null) listingData.price = Math.round(Number(listingData.price));
        if (listingData.slug) listingData.slug = slugify(String(listingData.slug));
        if (listingData.slug && existingListing.slug && listingData.slug !== existingListing.slug) {
            listingData.previousSlugs = slugHistory(existingListing.previousSlugs, existingListing.slug, String(listingData.slug));
        }
        if ("amenities" in listingData) {
            listingData.amenities = await assertDefaultAmenitiesExist(listingData.amenities);
        }
        if ("otherAmenities" in listingData) {
            listingData.otherAmenities = sanitizeStringList(listingData.otherAmenities);
        }

        // 3. Normalized Location (Privacy Jitter)
        if ("actualLocation" in listingData && !isJsonEqual(listingData.actualLocation, existingListing.actualLocation)) {
            const location = resolveListingLocation(
                listingData.actualLocation as Record<string, unknown> | null,
                existingListing.actualLocation
            );
            listingData.actualLocation = location.actualLocation;
            listingData.locationPoint = location.locationPoint ? { set: location.locationPoint } : { unset: true };
            if (location.actualLocation) {
                listingData.propertyStateCode = listingData.propertyStateCode || location.propertyStateCode;
            }
        }
        const sanitizedListingData = sanitizeListingJsonFields(listingData as Record<string, unknown>);
        const nextEquipment = "equipment" in listingData
            ? normalizeEquipmentInput(listingData.equipment as EquipmentItem[] | undefined)
            : (existingListing.equipment as EquipmentItem[]);
        const touchesEquipment = "equipment" in listingData || "equipmentPolicy" in listingData;
        const touchesAccess = "access" in listingData;
        if ("equipment" in listingData) sanitizedListingData.equipment = { set: nextEquipment };
        if (touchesAccess) {
            sanitizedListingData.access = { set: normalizeAccessInput(listingData.access as ListingAccess | null | undefined) };
        }
        if (touchesEquipment || touchesAccess) {
            // Saving these fields through the listing form confirms them: by the owner, or by ops when an admin edits.
            const previousStatus = existingListing.detailsStatus;
            const confirmedBy = existingListing.userId === userId ? "owner" : "ops";
            sanitizedListingData.detailsStatus = {
                set: {
                    equipment: touchesEquipment ? "confirmed" : previousStatus?.equipment ?? "missing",
                    access: touchesAccess ? "confirmed" : previousStatus?.access ?? "missing",
                    confirmedAt: new Date(),
                    confirmedBy,
                },
            };
        }

        // Check if main listing actually has changes
        const hasMainListingChanges = Object.keys(sanitizedListingData).some(key => {
            const val = (sanitizedListingData as Record<string, unknown>)[key];
            const existingVal = (existingListing as unknown as Record<string, unknown>)[key];
            if (val && typeof val === "object") return !isJsonEqual(val, existingVal);
            return val !== existingVal;
        });

        const shouldValidateSetCount = Array.isArray(sets) || listingData.hasSets === true;
        const touchesSetsOrPackages = Array.isArray(sets) || Array.isArray(packages) || listingData.hasSets === true;
        const [existingPkgs, existingSets] = await Promise.all([
            touchesSetsOrPackages
                ? prisma.package.findMany({ where: { listingId } })
                : Promise.resolve([]),
            touchesSetsOrPackages
                ? prisma.listingSet.findMany({ where: { listingId }, orderBy: [{ price: "asc" }, { position: "asc" }] })
                : Promise.resolve([]),
        ]);
        const nextHasSets = typeof listingData.hasSets === "boolean" ? listingData.hasSets : existingListing.hasSets;
        const nextSetCount = Array.isArray(sets) ? sets.length : existingSets.length;
        const nextAdditionalSetPricingType = "additionalSetPricingType" in listingData
            ? listingData.additionalSetPricingType
            : existingListing.additionalSetPricingType;
        const nextSetsHaveSamePrice = typeof listingData.setsHaveSamePrice === "boolean"
            ? listingData.setsHaveSamePrice
            : existingListing.setsHaveSamePrice;
        const nextUnifiedSetPrice = "unifiedSetPrice" in listingData
            ? listingData.unifiedSetPrice
            : existingListing.unifiedSetPrice;
        const nextSets = Array.isArray(sets) ? sets : existingSets;
        if (!nextHasSets && nextSetCount > 0) {
            throw new UserFacingError("Enable sets before adding listing sets");
        }
        if (shouldValidateSetCount && nextHasSets && nextSetCount < 1) {
            throw new UserFacingError("Listings with sets must have at least one set");
        }
        if (nextHasSets && nextSetCount > 1 && !nextAdditionalSetPricingType) {
            throw new UserFacingError("Choose how additional sets are priced");
        }
        if (nextHasSets && nextSetsHaveSamePrice) {
            const unifiedPrice = Number(nextUnifiedSetPrice);
            if (!Number.isInteger(unifiedPrice) || unifiedPrice < 1) {
                throw new UserFacingError("Unified set price must be at least ₹1");
            }
            if (nextSets.some((set) => Number((set as { price?: number }).price) !== unifiedPrice)) {
                throw new UserFacingError("Every set price must match the unified set price");
            }
        }
        const nextPackages = Array.isArray(packages) ? packages : existingPkgs.filter((pkg) => pkg.isActive);
        if (touchesSetsOrPackages && nextHasSets && !hasActivePackage(nextPackages as { isActive?: boolean }[])) {
            throw new UserFacingError(SETS_REQUIRE_PACKAGE_MESSAGE);
        }
        if (nextHasSets && nextPackages.some((pkg) => {
            const requiredSetCount = Number((pkg as { requiredSetCount?: number | null }).requiredSetCount || 0);
            return requiredSetCount > nextSetCount;
        })) {
            throw new UserFacingError("A package cannot require more sets than the listing contains");
        }
        const nextOperationalHours = "operationalHours" in listingData
            ? listingData.operationalHours
            : existingListing.operationalHours;
        const operatingWindowHours = getOperatingWindowHours(nextOperationalHours);
        const nextMinimumBookingHours = Number(
            "minimumBookingHours" in listingData ? listingData.minimumBookingHours : existingListing.minimumBookingHours || 0
        );
        if (nextMinimumBookingHours > 24 || (operatingWindowHours != null && nextMinimumBookingHours > operatingWindowHours)) {
            throw new UserFacingError("Minimum booking duration must fit within one operating day");
        }
        if (nextPackages.some((pkg) => {
            const duration = Number((pkg as { durationHours?: number }).durationHours || 0);
            return duration > 24 || (operatingWindowHours != null && duration > operatingWindowHours);
        })) {
            throw new UserFacingError("Every package duration must fit within the studio's daily operating window");
        }

        const previousMedia: ListingMediaSource = {
            imageSrc: existingListing.imageSrc,
            videoSrc: existingListing.videoSrc,
            addons: existingListing.addons,
            verifications: existingListing.verifications,
            sets: existingSets,
        };
        const nextMedia: ListingMediaSource = {
            imageSrc: "imageSrc" in sanitizedListingData ? sanitizedListingData.imageSrc : existingListing.imageSrc,
            videoSrc: "videoSrc" in sanitizedListingData ? sanitizedListingData.videoSrc : existingListing.videoSrc,
            addons: "addons" in sanitizedListingData ? sanitizedListingData.addons : existingListing.addons,
            verifications: "verifications" in sanitizedListingData ? sanitizedListingData.verifications : existingListing.verifications,
            sets: nextSets,
        };
        const orphanedRefs = orphanedListingMediaRefs(previousMedia, nextMedia);

        // 4. Atomic Transaction
        const hasChanges = await prisma.$transaction(async (tx) => {
            let hasChanges = false;

            // Update Main Listing if changed
            if (hasMainListingChanges && Object.keys(sanitizedListingData).length > 0) {
                hasChanges = true;
                await tx.listing.update({
                    where: { id: listingId },
                    data: {
                        ...sanitizedListingData,
                    } as Prisma.ListingUpdateInput,
                });
            }

            // Sync Packages
            if (listingData.hasSets === false && existingListing.hasSets) {
                hasChanges = true;
                await tx.package.updateMany({
                    where: { listingId },
                    data: {
                        requiredSetCount: null,
                        eligibleSetIds: [],
                    },
                });
            }

            if (Array.isArray(packages)) {
                const incomingIds = new Set(packages.map((pkg: { id?: string }) => pkg.id).filter(Boolean));
                const toDelete = existingPkgs.filter(p => p.isActive && !incomingIds.has(p.id)).map(p => p.id);
                const validEligibleSetIds = new Set(
                    Array.isArray(sets)
                        ? sets
                            .map((set) => (set as { id?: string }).id)
                            .filter((id): id is string => typeof id === "string" && existingSets.some((existingSet) => existingSet.id === id))
                        : existingSets.map((set) => set.id)
                );

                if (toDelete.length > 0) {
                    hasChanges = true;
                    const referencedPackageIds = new Set((await tx.reservation.findMany({
                        where: { listingId, setPackageId: { in: toDelete } },
                        select: { setPackageId: true },
                        distinct: ["setPackageId"],
                    })).map((reservation) => reservation.setPackageId).filter((id): id is string => !!id));
                    const unreferencedPackageIds = toDelete.filter((id) => !referencedPackageIds.has(id));
                    if (referencedPackageIds.size > 0) {
                        await tx.package.updateMany({
                            where: { id: { in: [...referencedPackageIds] } },
                            data: { isActive: false },
                        });
                    }
                    if (unreferencedPackageIds.length > 0) {
                        await tx.package.deleteMany({ where: { id: { in: unreferencedPackageIds } } });
                    }
                }

                for (const pkg of packages) {
                    const p = pkg as {
                        title?: string;
                        description?: string | null;
                        originalPrice?: number;
                        offeredPrice?: number;
                        features?: string[];
                        durationHours?: number;
                        requiredSetCount?: number | null;
                        fixedAddOn?: number | null;
                        eligibleSetIds?: string[];
                        isActive?: boolean;
                        id?: string;
                    };
                    const eligibleSetIds = Array.isArray(p.eligibleSetIds) ? p.eligibleSetIds.map(String).filter(Boolean) : [];
                    const invalidEligibleSetIds = nextHasSets ? eligibleSetIds.filter((id) => !validEligibleSetIds.has(id)) : [];
                    if (invalidEligibleSetIds.length > 0) throw new UserFacingError("Invalid package set eligibility");

                    const pData = {
                        title: String(p.title || "").trim(),
                        description: p.description ? String(p.description).trim().slice(0, 500) : null,
                        originalPrice: Math.round(Number(p.originalPrice) || 0),
                        offeredPrice: Math.round(Number(p.offeredPrice) || 0),
                        features: Array.isArray(p.features) ? p.features.map((f: unknown) => String(f)) : [],
                        durationHours: Math.round(Number(p.durationHours) || 0),
                        requiredSetCount: nextHasSets && p.requiredSetCount ? Number(p.requiredSetCount) : null,
                        fixedAddOn: p.fixedAddOn != null ? Math.max(0, Number(p.fixedAddOn)) : null,
                        eligibleSetIds: nextHasSets ? eligibleSetIds : [],
                        includedEquipment: validPackageEquipment(
                            (p as { includedEquipment?: PackageEquipmentRef[] }).includedEquipment,
                            nextEquipment
                        ),
                        isActive: p.isActive !== false,
                        listingId,
                    };

                    if (p.id) {
                        const existing = existingPkgs.find(ep => ep.id === p.id);
                        if (!existing) throw new UserFacingError("Invalid package for listing");
                        if (!isPackageEqual(pData, existing)) {
                            hasChanges = true;
                            await tx.package.update({ where: { id: p.id }, data: pData });
                        }
                    } else {
                        hasChanges = true;
                        await tx.package.create({ data: pData });
                    }
                }
            }

            // Sync Sets
            if (Array.isArray(sets)) {
                const incomingIds = new Set(sets.map((s: { id?: string }) => s.id).filter(Boolean));
                const toDelete = existingSets.filter(s => !incomingIds.has(s.id)).map(s => s.id);

                if (toDelete.length > 0) {
                    hasChanges = true;
                    const now = new Date();
                    const currentIstDate = formatInTimeZone(now, "Asia/Kolkata", "yyyy-MM-dd");
                    const reservationCandidates = await tx.reservation.findMany({
                        where: {
                            listingId,
                            setIds: { hasSome: toDelete },
                            startDate: { gte: new Date(`${currentIstDate}T00:00:00.000Z`) },
                            markedForDeletion: false,
                        },
                        select: { startDate: true, endTime: true },
                    });
                    const hasFutureReservation = reservationCandidates.some((reservation) => {
                        const endAt = parseReservationEndTimeForDate(reservation.startDate, reservation.endTime);
                        return !endAt || endAt.getTime() > now.getTime();
                    });
                    if (hasFutureReservation) {
                        throw new UserFacingError("Cannot delete sets with future reservations");
                    }
                    if (!Array.isArray(packages)) {
                        for (const pkg of existingPkgs) {
                            const eligibleSetIds = pkg.eligibleSetIds.filter((id) => !toDelete.includes(id));
                            if (eligibleSetIds.length !== pkg.eligibleSetIds.length) {
                                await tx.package.update({ where: { id: pkg.id }, data: { eligibleSetIds } });
                            }
                        }
                    }
                    await tx.listingSet.deleteMany({ where: { id: { in: toDelete } } });
                }

                for (let i = 0; i < sets.length; i++) {
                    const setData = sets[i] as { name?: string; description?: string; images?: string[]; price?: number; position?: number; id?: string; aesthetics?: string[]; setFeatures?: string[] };
                    const sData = {
                        name: String(setData.name || "").trim(),
                        description: setData.description || null,
                        images: Array.isArray(setData.images) ? setData.images.filter((img: unknown) => typeof img === "string" && !img.startsWith("blob:")) : [],
                        price: Math.round(Number(setData.price) || 0),
                        position: typeof setData.position === "number" ? setData.position : i,
                        aesthetics: Array.isArray(setData.aesthetics) ? setData.aesthetics.map(String) : [],
                        setFeatures: Array.isArray(setData.setFeatures) ? setData.setFeatures.map(String) : [],
                        listingId,
                    };

                    if (setData.id) {
                        const existing = existingSets.find(es => es.id === setData.id);
                        if (!existing) throw new UserFacingError("Invalid set for listing");
                        if (!isSetEqual(sData, existing)) {
                            hasChanges = true;
                            await tx.listingSet.update({ where: { id: setData.id }, data: sData });
                        }
                    } else {
                        hasChanges = true;
                        await tx.listingSet.create({ data: sData });
                    }
                }
            }

            return hasChanges;
        });

        if (hasChanges && orphanedRefs.length > 0) {
            void dispatchMediaDeletion({
                refs: orphanedRefs,
                ownerId: existingListing.userId,
                sourceId: listingId,
            });
        }

        if (hasChanges) await queueSearchReindex(listingId);

        const updatedListing = await ListingService.findById(listingId, { id: userId, role: allowAdmin ? "ADMIN" : "OWNER" });
        if (!updatedListing) {
            throw new UserFacingError(hasChanges ? "Listing update failed" : "Listing not found", hasChanges ? 500 : 404);
        }
        return updatedListing;
    }

    private static async discardUnreferencedMedia(
        fallbackOwnerId: string,
        listingId: string | undefined,
        payload: ListingMediaSource
    ): Promise<void> {
        try {
            const candidates = collectListingMediaRefs(payload);
            if (candidates.size === 0) return;

            let ownerId = fallbackOwnerId;
            const retained = new Set<string>();

            if (listingId && /^[a-f\d]{24}$/i.test(listingId)) {
                const [listing, sets] = await Promise.all([
                    prisma.listing.findUnique({
                        where: { id: listingId },
                        select: { userId: true, imageSrc: true, videoSrc: true, addons: true, verifications: true },
                    }),
                    prisma.listingSet.findMany({ where: { listingId }, select: { images: true } }),
                ]);
                if (listing) {
                    ownerId = listing.userId;
                    collectListingMediaRefs({ ...listing, sets }).forEach((ref) => retained.add(ref));
                }
            }

            const unreferenced = Array.from(candidates).filter((ref) => !retained.has(ref));
            if (unreferenced.length > 0) {
                void dispatchMediaDeletion({
                    refs: unreferenced,
                    ownerId,
                    sourceId: listingId,
                });
            }
        } catch (error) {
            console.error("[ListingService] Failed to discard unreferenced media", error);
        }
    }

    /**
     * User-initiated Listing Deletion
     */
    static async deleteListing(userId: string, listingId: string, allowAdmin = false): Promise<void> {
        const listing = await prisma.listing.findUnique({
            where: { id: listingId },
            select: { userId: true, archivedAt: true },
        });
        if (!listing) throw new UserFacingError("Listing not found", 404);
        if (listing.userId !== userId && !allowAdmin) throw new UserFacingError("Permission denied", 403);
        if (listing.archivedAt) return;

        await prisma.listing.update({
            where: { id: listingId },
            data: {
                active: false,
                archivedAt: new Date(),
                archivedById: userId,
            },
        });
    }

    /**
     * Administrative Status Update (Approve/Reject)
     */
    static async updateStatus(
        listingId: string,
        status: "VERIFIED" | "REJECTED" | "PENDING",
        active: boolean,
        review?: { reviewedById?: string; rejectionReason?: string | null }
    ): Promise<void> {
        if (status === "VERIFIED" || active) {
            const listing = await prisma.listing.findUnique({
                where: { id: listingId },
                select: { listingType: true, user: { select: { role: true, is_verified: true } } },
            });
            const hostCanGoLive = listing?.listingType === "CURATED"
                || listing?.user?.role === "ADMIN"
                || Boolean(listing?.user?.is_verified);
            if (listing && !hostCanGoLive) {
                throw new UserFacingError("Host profile must be verified before this listing can go live", 409);
            }
        }
        const updated = await prisma.listing.updateMany({
            where: {
                id: listingId,
                OR: [{ archivedAt: null }, { archivedAt: { isSet: false } }],
            },
            data: {
                status,
                active,
                reviewedAt: new Date(),
                reviewedById: review?.reviewedById,
                rejectionReason: review?.rejectionReason ?? null,
                accountDeactivatedAt: null,
            }
        });
        if (updated.count !== 1) {
            throw new UserFacingError("Archived listings cannot be reviewed", 409);
        }
        await queueSearchReindex(listingId);
    }

    /**
     * Calendar Blocking Logic
     */
    static async getBlocks(listingId: string) {
        const blocks = await prisma.listingBlock.findMany({
            where: { listingId },
            orderBy: [{ date: "asc" }, { startTime: "asc" }],
        });
        return blocks.map((block) => ({
            ...block,
            date: block.date.toISOString(),
            createdAt: block.createdAt.toISOString(),
        }));
    }


    static async createBlock(userId: string, listingId: string, data: ListingBlockData, allowAdmin = false) {
        const listing = await prisma.listing.findUnique({
            where: { id: listingId },
            select: { userId: true, archivedAt: true, sets: { select: { id: true } } },
        });
        if (!listing) throw new UserFacingError("Listing not found", 404);
        if (listing.userId !== userId && !allowAdmin) throw new UserFacingError("Permission denied", 403);
        if (listing.archivedAt) throw new UserFacingError("Archived listings cannot be modified", 409);

        const { date, startTime, endTime, setIds, reason } = data;
        const validSetIds = new Set(listing.sets.map((set) => set.id));
        if (setIds.some((setId) => !validSetIds.has(setId))) {
            throw new UserFacingError("One or more sets do not belong to this listing");
        }
        return await prisma.listingBlock.create({
            data: {
                listingId,
                date: new Date(date as string),
                startTime: String(startTime).trim(),
                endTime: String(endTime).trim(),
                setIds: Array.isArray(setIds) ? setIds.map(String) : [],
                reason: typeof reason === "string" ? reason.trim().slice(0, 500) : null,
            },
        });
    }

    /**
     * Data Retrieval: Fetches a list of listings based on filters.
     */
    static async getListings(params: {
        userId?: string;
        locationValue?: string;
        category?: string;
        type?: string;
        venueTypes?: string;
        aesthetics?: string;
        setFeatures?: string;
        hasSets?: boolean;
        date?: string;
    }): Promise<FullListing[]> {
        const { userId, hasSets, ...searchParams } = params;
        if (userId) return this.getOwnerListings(userId);

        const filters = await this.withSetMatches(
            studioFeedSearchParamsSchema.parse({ ...searchParams, hasSets: hasSets ? "true" : undefined })
        );
        const excludeIds = await this.unbookableListingIds(filters);
        const rows = await this.runFeedPipeline(
            buildFeedPipeline({ filters, sort: { region: null, origin: null, order: DEFAULT_BROWSE_SORT }, after: null, excludeIds })
        );
        const ids = rows.map(readRawId).filter((id): id is string => !!id);
        if (ids.length === 0) return [];

        const listings = await prisma.listing.findMany({
            where: { id: { in: ids } },
            include: { packages: true, sets: { orderBy: [{ price: "asc" }, { position: "asc" }] }, user: true },
        });
        const byId = new Map(listings.map((listing) => [listing.id, listing]));
        return ids
            .map((id) => byId.get(id))
            .filter((listing): listing is NonNullable<typeof listing> => Boolean(listing))
            .map((listing) => this.normalizeListingWithRelations(listing as ListingWithRelations))
            .filter((item): item is FullListing => item !== null);
    }

    private static async getOwnerListings(userId: string): Promise<FullListing[]> {
        const listings = await prisma.listing.findMany({
            where: { userId, OR: [{ archivedAt: null }, { archivedAt: { isSet: false } }] },
            orderBy: { createdAt: "desc" },
            include: { packages: true, sets: { orderBy: [{ price: "asc" }, { position: "asc" }] }, user: true },
        });
        const weightOf = (item: FullListing) =>
            item.status === "VERIFIED" && item.listingType === "STANDARD" ? 1 : item.listingType === "CURATED" ? 2 : 3;

        return listings
            .map((listing) => this.normalizeListingWithRelations(listing as ListingWithRelations))
            .filter((item): item is FullListing => item !== null)
            .sort((a, b) => weightOf(a) - weightOf(b) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    static async getListingFeedPage({
        filters,
        sort,
        cursor,
        size = FEED_PAGE_SIZE,
    }: {
        filters: StudioFeedFilters;
        sort: FeedSortContext;
        cursor?: string | null;
        size?: number;
    }): Promise<StudioFeedPage> {
        filters = await this.withSetMatches(filters);
        const after = cursor ? decodeFeedCursor(cursor) : null;
        const excludeIds = await this.unbookableListingIds(filters);
        // Only the first page needs the total; later pages are appended to a list that already
        // has it, and the count is a second aggregation we needn't pay for on every scroll.
        const [{ rows, sort: appliedSort }, total] = await Promise.all([
            this.queryFeedRows({ filters, sort, after, limit: size + 1, excludeIds }),
            after ? Promise.resolve(null) : this.countFeedRows(filters, excludeIds),
        ]);
        const pageRows = rows.slice(0, size);
        const lastRow = pageRows[pageRows.length - 1];

        // Distance comes off the pipeline rows, not the listing documents, so it has to be
        // carried across to the items the cards are built from.
        const distances = new Map<string, number>();
        for (const row of pageRows) {
            const id = readRawId(row);
            const km = distanceKmOf(row);
            if (id && km !== null) distances.set(id, km);
        }

        return {
            items: await this.loadFeedItems(pageRows.map(readRawId).filter((id): id is string => !!id), distances),
            nextCursor:
                rows.length > size && lastRow ? encodeFeedCursor(cursorFromRow(lastRow, appliedSort.order)) : null,
            nearestKm: after ? null : nearestKmOf(pageRows),
            total,
            origin: appliedSort.origin,
            region: appliedSort.region,
        };
    }

    private static async countFeedRows(filters: StudioFeedFilters, excludeIds: string[]): Promise<number> {
        const rows = (await this.runFeedPipeline(feedCountPipeline(filters, excludeIds))) as unknown as {
            total?: unknown;
        }[];
        const total = rows[0]?.total;
        return typeof total === "number" ? total : Number((total as { $numberInt?: string })?.$numberInt ?? 0);
    }

    /**
     * Set-level tags live on ListingSet, a separate collection, so listings whose *sets* match the
     * purpose, aesthetics or set features are looked up first. These ids always come from here,
     * never from the request.
     */
    private static async withSetMatches(filters: StudioFeedFilters): Promise<StudioFeedFilters> {
        const listingIdsWithSets = async (where: Prisma.ListingSetWhereInput) =>
            Array.from(new Set((await prisma.listingSet.findMany({ where, select: { listingId: true } })).map((set) => set.listingId)));
        const purpose = findShootPurpose(filters.purpose);
        const [purposeSetListingIds, aestheticSetListingIds, setFeatureSetListingIds] = await Promise.all([
            purpose?.setFeatures?.length ? listingIdsWithSets({ setFeatures: { hasSome: purpose.setFeatures } }) : undefined,
            filters.aesthetics?.length ? listingIdsWithSets({ aesthetics: { hasSome: filters.aesthetics } }) : undefined,
            filters.setFeatures?.length ? listingIdsWithSets({ setFeatures: { hasSome: filters.setFeatures } }) : undefined,
        ]);
        return { ...filters, purposeSetListingIds, aestheticSetListingIds, setFeatureSetListingIds };
    }

    private static async unbookableListingIds(filters: StudioFeedFilters): Promise<string[]> {
        if (!filters.date) return [];
        const candidates = (await this.runFeedPipeline(feedCandidatePipeline(filters)))
            .map(readRawId)
            .filter((id): id is string => !!id);
        const today = istDateKey(new Date());
        if (filters.date < today || filters.date > addDaysToDateKey(today, BOOKING_HORIZON_DAYS)) return candidates;

        const days = await loadDayAvailabilities({ listingIds: candidates, date: filters.date });
        return candidates.filter((id) => {
            const day = days.get(id);
            return !day || !isBookable(day);
        });
    }

    private static async queryFeedRows(params: {
        filters: StudioFeedFilters;
        sort: FeedSortContext;
        after: FeedCursor | null;
        limit: number;
        excludeIds: string[];
    }): Promise<{ rows: FeedRow[]; sort: FeedSortContext }> {
        const { sort, after } = params;
        if (!sort.origin) return { rows: await this.runFeedPipeline(buildFeedPipeline(params)), sort };

        try {
            return { rows: await this.runFeedPipeline(buildFeedPipeline(params)), sort };
        } catch (error) {
            if (after) throw error;
            // Distance sorting failed: keep the region grouping, drop distance. "Nearest first"
            // can't survive that, so it falls back to the relevance order rather than to an
            // arbitrary one - every studio would otherwise report the same distance of zero.
            console.error("[ListingService] Location-sorted feed failed; serving region-only order.", error);
            const regionOnly: FeedSortContext = {
                region: sort.region,
                origin: null,
                order: sort.order === "distance" ? DEFAULT_BROWSE_SORT : sort.order,
            };
            return { rows: await this.runFeedPipeline(buildFeedPipeline({ ...params, sort: regionOnly })), sort: regionOnly };
        }
    }

    private static async runFeedPipeline(pipeline: Record<string, unknown>[]): Promise<FeedRow[]> {
        return await prisma.listing.aggregateRaw({
            pipeline: pipeline as unknown as Prisma.InputJsonValue[],
        }) as unknown as FeedRow[];
    }

    private static async loadFeedItems(ids: string[], distances?: Map<string, number>): Promise<StudioFeedItem[]> {
        if (ids.length === 0) return [];
        const listings = await prisma.listing.findMany({
            where: { id: { in: ids } },
            select: {
                id: true,
                slug: true,
                title: true,
                imageSrc: true,
                price: true,
                locationValue: true,
                category: true,
                venueTypes: true,
                avgReviewRating: true,
                status: true,
                hasSets: true,
                carpetArea: true,
                maximumPax: true,
                listingType: true,
                priceRangeMin: true,
                priceRangeMax: true,
                actualLocation: true,
                equipmentPolicy: true,
                equipment: true,
                detailsStatus: true,
            },
        });
        const byId = new Map(listings.map((listing) => [listing.id, listing]));
        return ids
            .map((id) => byId.get(id))
            .filter((listing): listing is NonNullable<typeof listing> => Boolean(listing))
            .map((listing) => ({
                ...toStudioFeedItem(listing),
                lightsIncluded: hasLightsIncluded(listing),
                distanceKm: distances?.get(listing.id) ?? null,
            }));
    }

    static async getSearchCandidates({
        locationValues,
        origin,
        limit,
    }: {
        locationValues: string[];
        origin: LatLng | null;
        limit: number;
    }) {
        const { rows } = await this.queryFeedRows({ filters: { locationValues }, sort: { region: null, origin, order: "distance" }, after: null, limit, excludeIds: [] });
        const ids = rows.map(readRawId).filter((id): id is string => !!id);
        if (ids.length === 0) return [];

        const [listings, reviewCounts] = await Promise.all([
            prisma.listing.findMany({ where: { id: { in: ids } }, select: SEARCH_CANDIDATE_SELECT }),
            prisma.review.aggregateRaw({
                pipeline: [
                    { $match: { listingId: { $in: ids.map((id) => ({ $oid: id })) } } },
                    { $group: { _id: "$listingId", count: { $sum: 1 } } },
                ],
            }) as unknown as Promise<{ _id?: RawListingId["_id"]; count?: number | { $numberInt?: string } }[]>,
        ]);
        const amenityIds = Array.from(new Set(listings.flatMap((listing) => listing.amenities)));
        const amenities = amenityIds.length
            ? await prisma.amenities.findMany({ where: { id: { in: amenityIds } }, select: { id: true, name: true } })
            : [];

        const amenityName = new Map(amenities.map((amenity) => [amenity.id, amenity.name]));
        const countOf = new Map(reviewCounts.map((row) => [
            readRawId(row),
            Number(typeof row.count === "object" ? row.count?.$numberInt : row.count) || 0,
        ]));
        const byId = new Map(listings.map((listing) => [listing.id, listing]));

        return ids
            .map((id) => byId.get(id))
            .filter((listing): listing is NonNullable<typeof listing> => Boolean(listing))
            .filter((listing) => !(listing.listingType === "CURATED" && listing.mediaPurgedAt))
            .map((listing) => ({
                ...listing,
                amenityNames: listing.amenities.map((id) => amenityName.get(id)).filter((name): name is string => Boolean(name)),
                reviewCount: countOf.get(listing.id) ?? 0,
            }));
    }

    static async getRandomListings(limit: number = 3): Promise<FullListing[]> {
        limit = Number.isFinite(limit)
            ? Math.min(12, Math.max(1, Math.floor(limit)))
            : 3;
        // Featured picks must be bookable: curated listings are enquiry-only, so they're left out.
        const hydratableIds = await this.getHydratableListingIds({ active: true, status: "VERIFIED", listingType: "STANDARD" });
        const count = hydratableIds.length;

        if (count === 0) return [];

        if (count <= limit) {
            const listings = await prisma.listing.findMany({
                where: { id: { in: hydratableIds } },
                include: { packages: true, sets: { orderBy: [{ price: "asc" }, { position: "asc" }] }, user: true },
            });
            return shuffleCopy(listings)
                .map(l => this.normalizeListingWithRelations(l as ListingWithRelations))
                .filter((item): item is FullListing => item !== null);
        }

        const shuffledIds = shuffleCopy(hydratableIds).slice(0, limit);

        const listings = await prisma.listing.findMany({
            where: { id: { in: shuffledIds } },
            include: { packages: true, sets: { orderBy: [{ price: "asc" }, { position: "asc" }] }, user: true },
        });

        return shuffledIds
            .map(id => listings.find(l => l.id === id))
            .filter((l): l is NonNullable<typeof l> => !!l)
            .map(l => this.normalizeListingWithRelations(l as ListingWithRelations))
            .filter((item): item is FullListing => item !== null);
    }

    static async getFavoriteListings(listingIds: string[]): Promise<FullListing[]> {
        const uniqueIds = Array.from(new Set(listingIds.filter((id) => /^[a-f\d]{24}$/i.test(id)))).slice(0, 500);
        if (uniqueIds.length === 0) return [];

        const listings = await prisma.listing.findMany({
            where: {
                id: { in: uniqueIds },
                active: true,
                status: "VERIFIED",
                OR: [{ archivedAt: null }, { archivedAt: { isSet: false } }],
            },
            include: {
                packages: true,
                sets: { orderBy: [{ price: "asc" }, { position: "asc" }] },
                user: true,
            },
        });
        const byId = new Map(listings.map((listing) => [listing.id, listing]));
        return uniqueIds
            .map((id) => byId.get(id))
            .filter((listing): listing is NonNullable<typeof listing> => Boolean(listing))
            .map((listing) => this.normalizeListingWithRelations(listing as ListingWithRelations))
            .filter((listing): listing is FullListing => Boolean(listing));
    }

    static async findById(
        listingId: string,
        viewer?: { id: string; role: "CUSTOMER" | "OWNER" | "ADMIN" }
    ): Promise<FullListing | null> {
        const isObjectId = /^[0-9a-fA-F]{24}$/.test(listingId);
        const include = { user: true, packages: true, sets: { orderBy: [{ price: "asc" as const }, { position: "asc" as const }] }, blocks: true };

        const listing = isObjectId
            ? await prisma.listing.findFirst({ where: { id: listingId }, include })
            : (await prisma.listing.findFirst({ where: { slug: listingId }, include }))
                ?? (await prisma.listing.findFirst({ where: { previousSlugs: { has: listingId } }, include }));

        if (!listing || (listing.archivedAt && viewer?.role !== "ADMIN")) return null;
        const includePrivateLocation = Boolean(viewer && (viewer.role === "ADMIN" || viewer.id === listing.userId));
        return this.normalizeListingWithRelations(listing as ListingWithRelations, includePrivateLocation);
    }

    private static normalizeListingWithRelations(l: ListingWithRelations, includePrivateLocation = false): FullListing | null {
        const castJson = <T>(value: unknown, fallback: T): T => {
            if (value === null || value === undefined) return fallback;
            return value as T;
        };

        const normalizedTypes = Array.from(
            new Set(((l.type as string[]) || []).map(normaliseUseCase).filter((t): t is string => t !== null))
        );
        if (!l.user) {
            console.error(`[ListingService] Data integrity violation: Listing ${l.id} missing owner.`);
            return null;
        }

        const {
            verifications: _verifications,
            reviewedAt: _reviewedAt,
            reviewedById: _reviewedById,
            rejectionReason: _rejectionReason,
            curatedSource: _curatedSource,
            contactEmail: _contactEmail,
            notifyEmailSentAt: _notifyEmailSentAt,
            notifyReminderAt: _notifyReminderAt,
            inConversation: _inConversation,
            enquiryCount: _enquiryCount,
            accountDeactivatedAt: _accountDeactivatedAt,
            archivedAt: _archivedAt,
            archivedById: _archivedById,
            locationPoint: _locationPoint,
            user,
            ...publicListing
        } = l;

        return {
            ...publicListing,
            createdAt: l.createdAt.toISOString(),
            updatedAt: l.updatedAt?.toISOString() ?? null,
            amenities: (l.amenities as string[]) || [],
            otherAmenities: (l.otherAmenities as string[]) || [],
            type: normalizedTypes,
            addons: castJson<Addon[]>(l.addons, []),
            packages: l.packages
                ?.filter((pkg) => pkg.isActive)
                .map((pkg) => ({ ...pkg, createdAt: pkg.createdAt.toISOString() })) || [],
            operationalDays: castJson<{ start?: string; end?: string } | undefined>(l.operationalDays, undefined),
            operationalHours: castJson<{ start?: string; end?: string } | undefined>(l.operationalHours, undefined),
            actualLocation: includePrivateLocation
                ? castJson<ActualLocation | null>(l.actualLocation, null)
                : sanitizePublicLocation(l.actualLocation),
            ...(includePrivateLocation ? { contactEmail: l.contactEmail } : {}),
            sets: l.sets?.map(set => ({
                ...set,
                createdAt: set.createdAt.toISOString(),
                updatedAt: set.updatedAt.toISOString(),
            })) || [],
            blocks: l.blocks?.map(block => ({
                id: block.id,
                listingId: block.listingId,
                date: block.date.toISOString(),
                startTime: block.startTime,
                endTime: block.endTime,
                setIds: block.setIds,
                createdAt: block.createdAt.toISOString(),
            })) || [],
            carpetArea: l.carpetArea,
            maximumPax: l.maximumPax,
            minimumBookingHours: l.minimumBookingHours,
            avgReviewRating: l.avgReviewRating ?? undefined,
            instantBooking: l.instantBooking,
            videoSrc: l.videoSrc,
            user: {
                id: user.id,
                name: user.name,
                image: user.image,
                profileImage: user.profileImage,
                role: user.role,
                is_verified: user.is_verified,
                googleCalendarConnected: user.googleCalendarConnected,
                title: user.title,
                description: user.description,
                languages: user.languages,
            },
        };
    }

    static async deleteBlock(userId: string, listingId: string, blockId: string, allowAdmin = false) {
        const block = await prisma.listingBlock.findUnique({
            where: { id: blockId },
            include: { listing: { select: { userId: true } } },
        });
        if (!block) throw new UserFacingError("Block not found", 404);
        if (block.listing.userId !== userId && !allowAdmin) throw new UserFacingError("Permission denied", 403);
        if (block.listingId !== listingId) throw new UserFacingError("Invalid request", 400);

        await prisma.listingBlock.delete({ where: { id: blockId } });
    }
}
