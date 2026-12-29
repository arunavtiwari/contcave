import { createObjectId, isObjectId } from "@/lib/db/objectId";
import { discardUploadedMedia } from "@/lib/storage/discard";
import { uploadToR2 } from "@/lib/storage/upload";
import { Addon } from "@/types/addon";

const UPLOAD_CONCURRENCY = 4;

interface AddonMediaInput {
  id?: string;
  name: string;
  price: number;
  qty: number;
  imageUrl?: string;
}

type UploadedSet<TSet> = Omit<TSet, "id" | "images" | "position"> & {
  id?: string;
  images: string[];
  position: number;
};

type ListingMedia = {
  imageSrc?: string[] | null;
  videoSrc?: string | null;
  sets?: { id?: string; images?: string[] | null }[] | null;
  addons?: { id?: string; imageUrl?: string | null }[] | null;
};

export type PendingUpload = { source: string; folder: string; label: string };

/** Media picked in the browser that isn't in storage yet. */
export const isLocalMedia = (ref: string): boolean => ref.startsWith("blob:") || ref.startsWith("data:");

export const mediaRefsOf = (media: ListingMedia): string[] =>
  [
    ...(media.imageSrc ?? []),
    media.videoSrc ?? "",
    ...(media.sets ?? []).flatMap((set) => set.images ?? []),
    ...(media.addons ?? []).map((addon) => addon.imageUrl ?? ""),
  ].filter(Boolean);

/** Rewrites every media ref, dropping the ones `map` returns null for. */
export function mapMediaRefs<T extends ListingMedia>(media: T, map: (ref: string) => string | null): T {
  const mapAll = (refs: string[]) => refs.map(map).filter((ref): ref is string => ref !== null);
  return {
    ...media,
    ...(media.imageSrc && { imageSrc: mapAll(media.imageSrc) }),
    ...(media.videoSrc && { videoSrc: map(media.videoSrc) }),
    ...(media.sets && { sets: media.sets.map((set) => ({ ...set, images: mapAll(set.images ?? []) })) }),
    ...(media.addons && {
      addons: media.addons.map((addon) => (addon.imageUrl ? { ...addon, imageUrl: map(addon.imageUrl) ?? "" } : addon)),
    }),
  };
}

export function pendingUploads(listingId: string, media: ListingMedia): PendingUpload[] {
  const root = `listings/${listingId}`;
  return [
    ...(media.imageSrc ?? []).map((source) => ({ source, folder: `${root}/media/main`, label: "Photo" })),
    { source: media.videoSrc ?? "", folder: `${root}/media/videos`, label: "Video tour" },
    ...(media.sets ?? []).flatMap((set, index) =>
      (set.images ?? []).map((source) => ({ source, folder: `${root}/media/sets/${set.id ?? `set-${index}`}`, label: "Set photo" }))
    ),
    ...(media.addons ?? []).map((addon, index) => ({
      source: addon.imageUrl ?? "",
      folder: `${root}/addons/${addon.id ?? `addon-${index}`}`,
      label: "Add-on photo",
    })),
  ].filter(({ source }) => isLocalMedia(source));
}

/** Tries every file, so one failure never costs the others their upload. */
export async function uploadPending(
  pending: PendingUpload[],
  onUploaded?: (source: string, url: string) => void
): Promise<{ uploaded: Map<string, string>; failed: PendingUpload[] }> {
  const uploaded = new Map<string, string>();
  const failed: PendingUpload[] = [];
  const queue = [...pending];

  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      try {
        const [url] = await uploadToR2([item.source], item.folder);
        uploaded.set(item.source, url);
        onUploaded?.(item.source, url);
      } catch (error) {
        console.error("Listing media upload failed", error);
        failed.push(item);
      }
    }
  };
  await Promise.all(Array.from({ length: UPLOAD_CONCURRENCY }, worker));

  return { uploaded, failed: pending.filter((item) => failed.includes(item)) };
}

/**
 * Files this save uploaded, i.e. refs in the upload result that weren't already saved URLs in
 * the form. Only these may be discarded if the save fails: existing photos must never be sent
 * to cleanup, or a failed save could delete images the listing still shows.
 */
export function collectUploadedMediaRefs(result: ListingMedia, before: ListingMedia): string[] {
  const existing = new Set(mediaRefsOf(before));
  return mediaRefsOf(result).filter((ref) => !existing.has(ref));
}

export async function uploadListingMedia<TSet extends { id?: string; images?: string[] }>(
  listingId: string,
  media: {
    imageSrc?: string[];
    videoSrc?: string | null;
    sets?: TSet[];
    addons?: AddonMediaInput[];
    createMissingSetIds?: boolean;
    createMissingAddonIds?: boolean;
  }
): Promise<{
  imageSrc: string[];
  videoSrc: string | null;
  sets: UploadedSet<TSet>[];
  addons: Addon[];
}> {
  const prepared = {
    imageSrc: media.imageSrc ?? [],
    videoSrc: media.videoSrc ?? null,
    sets: (media.sets ?? []).map((set, position) => {
      const { id: inputId, images, ...fields } = set;
      const id = inputId && isObjectId(inputId) ? inputId : media.createMissingSetIds === false ? undefined : createObjectId();
      return { ...fields, ...(id && { id }), images: images ?? [], position } as UploadedSet<TSet>;
    }),
    addons: (media.addons ?? []).map((addon): Addon => {
      const id = addon.id || (media.createMissingAddonIds === false ? undefined : createObjectId());
      return { ...addon, ...(id && { id }), imageUrl: addon.imageUrl ?? "" };
    }),
  };

  const { uploaded, failed } = await uploadPending(pendingUploads(listingId, prepared));
  if (failed.length > 0) {
    await discardUploadedMedia([...uploaded.values()]);
    throw new Error("Some photos or videos didn't upload. Please try again.");
  }
  return mapMediaRefs(prepared, (ref) => uploaded.get(ref) ?? ref);
}
