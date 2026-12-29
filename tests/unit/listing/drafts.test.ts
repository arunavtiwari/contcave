import { beforeEach, describe, expect, it, vi } from "vitest";

import { dispatchMediaDeletion } from "@/lib/storage/mediaDeletion";
import { listingDraftSchema } from "@/schemas/listingDraft";

import { FakeCollection } from "../../support/fakeMongo";

const { db } = vi.hoisted(() => ({ db: {} as { listingDraft: FakeCollection } }));

vi.mock("@/lib/storage/mediaDeletion", () => ({ dispatchMediaDeletion: vi.fn() }));
vi.mock("@/lib/prismadb", () => ({ default: db }));
vi.stubEnv("NEXT_PUBLIC_CLOUDFLARE_PUBLIC_URL", "https://assets.contcave.com");

const { deleteListingDraft, getListingDraft, getListingDraftSummary, saveListingDraft } = await import("@/lib/listing/drafts");

const id = (digit: string) => digit.repeat(24);
const HOST = id("a");
const OTHER_HOST = id("b");
const LISTING = id("c");
const PHONE = id("1");
const LAPTOP = id("2");
const photo = (name: string) => `https://assets.contcave.com/users/${HOST}/listings/${LISTING}/media/main/${name}.webp`;

const draft = (over: Record<string, unknown> = {}) =>
    listingDraftSchema.parse({ listingId: LISTING, step: "images", uploads: [], revision: 0, editorId: PHONE, values: { title: "White Loft" }, ...over });

beforeEach(() => {
    db.listingDraft = new FakeCollection("userId");
    vi.clearAllMocks();
});

describe("listing draft input", () => {
    it("drops documents, the signature, its consent and unknown fields", () => {
        const values = { title: "Loft", verifications: { documents: [{}] }, agreementSignature: { url: "x" }, terms: true, userId: OTHER_HOST, status: "VERIFIED" };
        expect(draft({ values }).values).toEqual({ title: "Loft" });
    });

    it("refuses a draft too large to store and files that aren't stored links", () => {
        expect(() => draft({ values: { description: "x".repeat(300_001) } })).toThrow();
        expect(() => draft({ uploads: ["blob:https://contcave.com/1"] })).toThrow();
    });
});

describe("listing drafts", () => {
    it("are read back only by their own host", async () => {
        await saveListingDraft(HOST, draft());
        expect(await getListingDraft(HOST)).toMatchObject({ listingId: LISTING, step: "images", revision: 1, values: { title: "White Loft" } });
        expect(await getListingDraft(OTHER_HOST)).toBeNull();
    });

    it("refuse an old tab after another device saved, but let the newer one continue", async () => {
        await saveListingDraft(HOST, draft());
        await saveListingDraft(HOST, draft({ revision: 1, editorId: LAPTOP, values: { title: "Laptop" } }));

        await expect(saveListingDraft(HOST, draft({ revision: 1, values: { title: "Old tab" } }))).rejects.toThrow("changed somewhere else");
        await saveListingDraft(HOST, draft({ revision: 2, editorId: LAPTOP, values: { title: "Laptop again" } }));
        expect((await getListingDraft(HOST))?.values).toEqual({ title: "Laptop again" });
    });

    it("let the same form save again when an earlier answer never reached it", async () => {
        await saveListingDraft(HOST, draft());
        expect(await saveListingDraft(HOST, draft({ values: { title: "Retried" } }))).toEqual({ revision: 2 });
    });

    it("don't replace a different unfinished listing, or come back once deleted", async () => {
        await saveListingDraft(HOST, draft());
        await expect(saveListingDraft(HOST, draft({ listingId: id("d"), editorId: LAPTOP }))).rejects.toThrow("changed somewhere else");
        await deleteListingDraft(HOST, LISTING);
        await expect(saveListingDraft(HOST, draft({ revision: 1 }))).rejects.toThrow("changed somewhere else");
    });

    it("send every file they uploaded to cleanup when deleted", async () => {
        await saveListingDraft(HOST, draft({ uploads: [photo("one")] }));
        await saveListingDraft(HOST, draft({ uploads: [photo("two")], revision: 1 }));
        await deleteListingDraft(HOST, LISTING);
        expect(dispatchMediaDeletion).toHaveBeenCalledExactlyOnceWith({ refs: [photo("one"), photo("two")], ownerId: HOST, runAt: expect.any(Date) });
        expect(await getListingDraft(HOST)).toBeNull();
    });

    it("stay when another listing is created or deleted", async () => {
        await saveListingDraft(HOST, draft({ uploads: [photo("one")] }));
        await deleteListingDraft(HOST, id("d"));
        await deleteListingDraft(OTHER_HOST, LISTING);
        expect(await getListingDraft(HOST)).not.toBeNull();
        expect(dispatchMediaDeletion).not.toHaveBeenCalled();
    });
});

describe("draft summary", () => {
    it("uses the first stored photo as the cover", async () => {
        const values = { title: "White Loft", locationValue: "Delhi", imageSrc: ["blob:https://contcave.com/1", photo("one")] };
        await saveListingDraft(HOST, draft({ values }));
        expect(await getListingDraftSummary(HOST)).toEqual({ title: "White Loft", locationValue: "Delhi", cover: photo("one") });
    });

    it("copes with a draft that has almost nothing in it", async () => {
        await saveListingDraft(HOST, draft({ values: {} }));
        expect(await getListingDraftSummary(HOST)).toEqual({ title: "", locationValue: "", cover: null });
        expect(await getListingDraftSummary(OTHER_HOST)).toBeNull();
    });
});
