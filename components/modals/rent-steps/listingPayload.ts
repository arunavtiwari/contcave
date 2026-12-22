import type { VerificationDocument, VerificationPayload } from "@/components/inputs/SpaceVerification";
import type { uploadListingMedia } from "@/lib/listing/mediaUpload";
import { isRichTextEmpty } from "@/lib/richText";
import { uploadToR2 } from "@/lib/storage/upload";
import type { ListingSchema } from "@/schemas/listing";
import type { Package } from "@/types/package";

export type RentModalFormValues = ListingSchema;

type VerificationDocumentInput = Omit<Partial<VerificationDocument>, "file"> & {
  name?: string;
  type?: string;
  file?: unknown;
};
type VerificationPayloadInput = {
  documents?: VerificationDocumentInput[];
  code?: string;
} | null | undefined;

export const rentFormDefaults = (): RentModalFormValues => ({
  listingType: "STANDARD",
  category: "",
  locationValue: "",
  actualLocation: null,
  imageSrc: [],
  videoSrc: null,
  title: "",
  description: "",
  price: 0,
  extraHourPrice: null,
  priceRangeMin: null,
  priceRangeMax: null,
  mapsUrl: "",
  websiteUrl: "",
  instagramHandle: "",
  contactEmail: "",
  amenities: [],
  otherAmenities: [],
  addons: [],
  equipmentPolicy: null,
  equipment: [],
  access: null,
  type: [],
  venueTypes: [],
  aesthetics: [],
  setFeatures: [],
  instantBooking: false,
  hasSets: false,
  setsHaveSamePrice: false,
  unifiedSetPrice: null,
  sets: [],
  additionalSetPricingType: null,
  packages: [],
  carpetArea: 0,
  operationalDays: { start: "Mon", end: "Sun" },
  operationalHours: { start: "9:00 AM", end: "9:00 PM" },
  minimumBookingHours: 0,
  maximumPax: 0,
  verifications: null,
  terms: false,
  agreementSignature: null,
  customTerms: "",
});

const toStoredVerificationDocument = (document: VerificationDocumentInput): VerificationDocument => ({
  original_filename: document.original_filename || "",
  bytes: Number(document.bytes || 0),
  format: document.format || "pdf",
  resource_type: document.resource_type || "raw",
  ...(document.public_id ? { public_id: document.public_id } : {}),
  ...(document.version != null ? { version: document.version } : {}),
  ...(document.thumbnail ? { thumbnail: document.thumbnail } : {}),
  ...(document.url ? { url: document.url } : {}),
  ...(document.storageRef ? { storageRef: document.storageRef } : {}),
});

export const toStoredVerificationPayload = (
  verifications: VerificationPayloadInput
): VerificationPayload | undefined => {
  if (!verifications) return undefined;

  return {
    ...verifications,
    documents: Array.isArray(verifications.documents)
      ? verifications.documents
        .map(toStoredVerificationDocument)
        .filter((document) => Boolean(document.url || document.storageRef))
      : [],
  };
};

export const createObjectId = () => {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
};

export async function uploadVerificationDocuments(
  listingId: string,
  verifications: VerificationPayloadInput,
  onUploaded: (refs: string[]) => void
): Promise<VerificationDocument[]> {
  const docsWithFiles = (verifications?.documents ?? []).filter((doc) => doc.file);
  if (docsWithFiles.length === 0) return [];

  const uploadedRefs = await uploadToR2(
    docsWithFiles.map((doc) => doc.file as File),
    `listings/${listingId}/compliance/verification/general`,
    { access: "private" }
  );
  onUploaded(uploadedRefs);

  return docsWithFiles.map((doc, index) => {
    const storageRef = uploadedRefs[index];
    if (!storageRef) throw new Error("A verification document did not finish uploading");
    return {
      original_filename: doc.original_filename || "",
      bytes: doc.bytes || 0,
      format: "pdf",
      resource_type: "raw",
      public_id: storageRef.replace(/^r2-private:\/\//, ""),
      version: 1,
      storageRef,
    };
  });
}

type ListingPayloadParts = {
  listingId: string;
  locationValue: string;
  mediaResults: Awaited<ReturnType<typeof uploadListingMedia<NonNullable<RentModalFormValues["sets"]>[number]>>>;
  verifications: Record<string, unknown>;
};

export function buildListingPayload(
  data: RentModalFormValues,
  { listingId, locationValue, mediaResults, verifications }: ListingPayloadParts
) {
  const isListingCurated = data.listingType === "CURATED";

  return {
    id: listingId,
    listingType: data.listingType ?? "STANDARD",
    title: data.title,
    description: data.description,
    imageSrc: mediaResults.imageSrc,
    videoSrc: mediaResults.videoSrc,
    category: data.category,
    locationValue,
    actualLocation: {
      ...data.actualLocation!,
      latlng: data.actualLocation!.latlng as [number, number]
    },
    price: isListingCurated ? 0 : Number(data.price),
    extraHourPrice: isListingCurated ? null : Number(data.extraHourPrice),
    priceRangeMin: isListingCurated ? (data.priceRangeMin ?? null) : null,
    priceRangeMax: isListingCurated ? (data.priceRangeMax ?? null) : null,
    mapsUrl: data.mapsUrl || null,
    websiteUrl: data.websiteUrl || null,
    instagramHandle: data.instagramHandle || null,
    amenities: Array.isArray(data.amenities) ? data.amenities : [],
    otherAmenities: Array.isArray(data.otherAmenities) ? data.otherAmenities : [],
    addons: mediaResults.addons,
    equipmentPolicy: data.equipmentPolicy ?? null,
    equipment: data.equipment ?? [],
    access: data.access ?? null,
    carpetArea: data.carpetArea || 0,
    operationalHours: (data.operationalHours?.start && data.operationalHours?.end) ? {
      start: String(data.operationalHours.start),
      end: String(data.operationalHours.end)
    } : undefined,
    operationalDays: (data.operationalDays?.start && data.operationalDays?.end) ? {
      start: data.operationalDays.start,
      end: data.operationalDays.end
    } : undefined,
    minimumBookingHours: Number(data.minimumBookingHours || 1),
    maximumPax: Number(data.maximumPax || 1),
    instantBooking: data.instantBooking ?? false,
    type: data.type ?? [],
    venueTypes: data.venueTypes ?? [],
    aesthetics: data.hasSets ? [] : (data.aesthetics ?? []),
    setFeatures: data.hasSets ? [] : (data.setFeatures ?? []),
    packages: Array.isArray(data.packages) ? (data.packages as Package[]).map(p => ({
      ...p,
      isActive: p.isActive !== false,
    })) : [],
    verifications,
    terms: data.terms,
    customTerms: isRichTextEmpty(data.customTerms) ? undefined : String(data.customTerms).trim(),
    hasSets: data.hasSets,
    setsHaveSamePrice: Boolean(data.setsHaveSamePrice),
    unifiedSetPrice: data.setsHaveSamePrice ? Number(data.unifiedSetPrice) : undefined,
    additionalSetPricingType: data.hasSets ? data.additionalSetPricingType : null,
    sets: mediaResults.sets.map((s) => ({
      id: s.id,
      name: String(s.name).trim(),
      description: s.description ? String(s.description).trim() : null,
      images: s.images || [],
      price: Number(s.price || 0),
      position: s.position,
      aesthetics: s.aesthetics ?? [],
      setFeatures: s.setFeatures ?? [],
    })),
  };
}
