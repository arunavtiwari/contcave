import { beforeEach, describe, expect, it, vi } from "vitest";

import { mapMediaRefs, pendingUploads, uploadListingMedia, uploadPending } from "@/lib/listing/mediaUpload";
import { discardUploadedMedia } from "@/lib/storage/discard";
import { uploadToR2 } from "@/lib/storage/upload";

vi.mock("@/lib/storage/upload", () => ({ uploadToR2: vi.fn() }));
vi.mock("@/lib/storage/discard", () => ({ discardUploadedMedia: vi.fn() }));

const LISTING_ID = "a".repeat(24);
const SAVED = "https://assets.contcave.com/saved.webp";
const urlFor = (source: string) => `https://assets.contcave.com/${source.slice(5)}.webp`;
const media = {
    imageSrc: ["blob:one", SAVED, "blob:two"],
    videoSrc: "blob:tour",
    sets: [{ name: "Loft", images: ["blob:set"] }],
    addons: [{ name: "Smoke", price: 1, qty: 1, imageUrl: "blob:addon" }, { name: "Light", price: 1, qty: 1, imageUrl: "" }],
};

const failing = new Set<string>();

beforeEach(() => {
    failing.clear();
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(uploadToR2).mockImplementation(async ([source]) => {
        if (failing.has(source as string)) throw new Error("403");
        return [urlFor(source as string)];
    });
});

describe("pendingUploads", () => {
    it("lists every file still in the browser and skips saved ones", () => {
        expect(pendingUploads(LISTING_ID, media).map(({ source, label }) => [source, label])).toEqual([
            ["blob:one", "Photo"],
            ["blob:two", "Photo"],
            ["blob:tour", "Video tour"],
            ["blob:set", "Set photo"],
            ["blob:addon", "Add-on photo"],
        ]);
    });
});

describe("uploadPending", () => {
    it("uploads the rest when one file fails, then retries only that file", async () => {
        failing.add("blob:one");
        const first = await uploadPending(pendingUploads(LISTING_ID, media));
        expect(first.failed.map(({ source }) => source)).toEqual(["blob:one"]);
        expect(first.uploaded.size).toBe(4);

        failing.clear();
        vi.mocked(uploadToR2).mockClear();
        const remaining = mapMediaRefs(media, (ref) => first.uploaded.get(ref) ?? ref);
        const second = await uploadPending(pendingUploads(LISTING_ID, remaining));
        expect(uploadToR2).toHaveBeenCalledTimes(1);
        expect(mapMediaRefs(remaining, (ref) => second.uploaded.get(ref) ?? ref).imageSrc).toEqual([urlFor("blob:one"), SAVED, urlFor("blob:two")]);
    });
});

describe("mapMediaRefs", () => {
    it("drops refs mapped to null and keeps the order of the rest", () => {
        const kept = mapMediaRefs(media, (ref) => (ref === SAVED ? ref : null));
        expect(kept).toMatchObject({ imageSrc: [SAVED], videoSrc: null, sets: [{ name: "Loft", images: [] }] });
        expect(kept.addons.map(({ imageUrl }) => imageUrl)).toEqual(["", ""]);
    });
});

describe("uploadListingMedia", () => {
    it("returns stored URLs with ids and positions", async () => {
        const result = await uploadListingMedia(LISTING_ID, media);
        expect(result.imageSrc).toEqual([urlFor("blob:one"), SAVED, urlFor("blob:two")]);
        expect(result.videoSrc).toBe(urlFor("blob:tour"));
        expect(result.sets[0]).toMatchObject({ name: "Loft", position: 0, images: [urlFor("blob:set")], id: expect.stringMatching(/^[0-9a-f]{24}$/) });
        expect(result.addons[1]).toMatchObject({ name: "Light", imageUrl: "", id: expect.any(String) });
    });

    it("leaves ids out when the caller asks, as the edit page does", async () => {
        const result = await uploadListingMedia(LISTING_ID, { ...media, createMissingSetIds: false, createMissingAddonIds: false });
        expect(result.sets[0]).not.toHaveProperty("id");
        expect(result.addons[0]).not.toHaveProperty("id");
    });

    it("throws and discards only the new files when one fails", async () => {
        failing.add("blob:two");
        await expect(uploadListingMedia(LISTING_ID, media)).rejects.toThrow("didn't upload");
        const discarded = vi.mocked(discardUploadedMedia).mock.calls[0][0];
        expect(discarded).toHaveLength(4);
        expect(discarded).not.toContain(SAVED);
    });
});
