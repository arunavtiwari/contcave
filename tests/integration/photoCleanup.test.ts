import crypto from "node:crypto";

import type { Prisma } from "@prisma/client";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DAY_MS } from "@/lib/time";

import { prisma } from "../support/db";
import { date, oid } from "../support/fakeMongo";

const { scheduleQstashJob, send } = vi.hoisted(() => ({ scheduleQstashJob: vi.fn(), send: vi.fn() }));

vi.mock("@/lib/cron/qstash", async (importOriginal) => ({ ...(await importOriginal<object>()), scheduleQstashJob }));
vi.mock("@/lib/storage/r2", () => ({ r2: { send } }));

const { cleanUpAbandonedDrafts, openListingDraft, saveListingDraft } = await import("@/lib/listing/drafts");
const { createMissingPhotoSizes } = await import("@/lib/storage/missingPhotoSizes");
const { executeMediaDeletion } = await import("@/lib/storage/mediaDeletion");
const { listingDraftSchema } = await import("@/schemas/listingDraft");

type RawDoc = Prisma.InputJsonObject;

const COLLECTIONS = ["ListingDraft", "Listing", "ListingSet", "User", "Reservation", "AdditionalCharge"];
const objectId = () => crypto.randomBytes(12).toString("hex");
const daysAgo = (days: number) => date(new Date(Date.now() - days * DAY_MS));

const HOST = objectId();
const OTHER = objectId();
const LISTING = objectId();
const RESERVATION = objectId();
const photo = (name = "one", host = HOST, listing = LISTING) => `https://assets.contcave.com/users/${host}/listings/${listing}/media/main/${name}.jpg`;

/** Writes records exactly as given, the way old or hand-edited ones look, without Prisma filling anything in. */
const insert = (collection: string, ...documents: RawDoc[]) => prisma.$runCommandRaw({ insert: collection, documents });

const user = (id: string): RawDoc => ({ _id: oid(id), email: `${id}@example.test` });
const listing = (fields: RawDoc): RawDoc => ({ _id: oid(LISTING), userId: oid(HOST), slug: `studio-${LISTING}`, ...fields });
const draft = (fields: RawDoc = {}): RawDoc => ({
  _id: oid(HOST), listingId: oid(LISTING), step: "images", values: {}, uploads: [photo()], revision: 3, editorId: objectId(),
  updatedAt: daysAgo(200), ...fields,
});
const markedDraft = (fields: RawDoc = {}) => draft({ cleanupMarkedAt: daysAgo(31), ...fields });
const without = (doc: RawDoc, field: string): RawDoc => Object.fromEntries(Object.entries(doc).filter(([name]) => name !== field));

const drafts = async () => (await prisma.listingDraft.findRaw({})) as unknown as Record<string, unknown>[];
const deletedKeys = () => send.mock.calls.flatMap(([command]) => command.input.Delete.Objects.map(({ Key }: { Key: string }) => Key));
const removePhoto = (ref = photo()) => executeMediaDeletion({ refs: [ref], ownerId: HOST });

/** Runs the deletions the cleanup scheduled for a day later, as QStash would. */
const runScheduledDeletions = async () => {
  for (const [{ refs, ownerId, sourceId }] of scheduleQstashJob.mock.calls) await executeMediaDeletion({ refs, ownerId, sourceId });
};

const setDraftDates = (dates: RawDoc) =>
  prisma.$runCommandRaw({ update: "ListingDraft", updates: [{ q: { _id: oid(HOST) }, u: { $set: dates } }] });

beforeEach(async () => {
  vi.stubEnv("NEXT_PUBLIC_CLOUDFLARE_PUBLIC_URL", "https://assets.contcave.com");
  vi.stubEnv("CLOUDFLARE_R2_BUCKET_NAME", "public-bucket");
  vi.stubEnv("CLOUDFLARE_R2_PRIVATE_BUCKET_NAME", "private-bucket");
  scheduleQstashJob.mockReset().mockResolvedValue({ messageId: "m" });
  send.mockReset().mockResolvedValue({});
  for (const name of COLLECTIONS) await prisma.$runCommandRaw({ delete: name, deletes: [{ q: {}, limit: 0 }] });
  await insert("User", user(HOST), user(OTHER));
});

describe("photos whose sizes were never made", () => {
  it("makes them for photos on recently changed studios and profiles, and leaves everything else alone", async () => {
    const picture = await sharp({ create: { width: 40, height: 30, channels: 3, background: "red" } }).jpeg().toBuffer();
    const stored = new Map<string, Uint8Array>();
    const store = (url: string, content: Buffer = picture) => stored.set(new URL(url).pathname.slice(1), content);
    const [missing, partial, ready, old, damaged, profile, setOnly] = ["missing", "partial", "ready", "old", "damaged", "profile", "setOnly"].map((name) => photo(name));
    for (const url of [missing, partial, ready, old, profile, setOnly]) store(url);
    store(damaged, Buffer.from("not a photo"));
    store(`${partial}.w320.webp`);
    for (const width of [320, 640, 1080, 1920]) store(`${ready}.w${width}.webp`);
    const before = new Map(stored);
    send.mockImplementation(async ({ constructor, input }: { constructor: { name: string }; input: { Key: string; Body?: Buffer } }) => {
      const content = stored.get(input.Key);
      if (constructor.name === "PutObjectCommand") return void stored.set(input.Key, input.Body!);
      if (!content) throw Object.assign(new Error("Not found"), { $metadata: { httpStatusCode: 404 } });
      return { ContentLength: content.length, Body: { transformToByteArray: async () => content } };
    });

    const setEdited = objectId();
    await insert("Listing",
      listing({ imageSrc: [ready, missing, damaged], updatedAt: daysAgo(1) }),
      listing({ _id: oid(setEdited), slug: "set-edited", imageSrc: [ready], updatedAt: daysAgo(30) }),
      listing({ _id: oid(objectId()), slug: "old", imageSrc: [old], updatedAt: daysAgo(30) }),
      listing({ _id: oid(objectId()), slug: "undated", imageSrc: [old] }));
    const set = (listingId: string, image: string): RawDoc =>
      ({ _id: oid(objectId()), listingId: oid(listingId), name: "Set", images: [image], price: 1, position: 0, createdAt: daysAgo(1), updatedAt: daysAgo(1) });
    await insert("ListingSet", set(LISTING, partial), set(setEdited, setOnly));
    await insert("User", { ...user(objectId()), profileImage: profile, createdAt: daysAgo(1), updatedAt: daysAgo(1) });

    const results = await createMissingPhotoSizes();
    const key = (url: string) => new URL(url).pathname.slice(1);
    expect(new Set(results.map(({ id, status }) => `${status} ${id}`))).toEqual(new Set([
      `created ${key(missing)}`, `created ${key(partial)}`, `created ${key(profile)}`, `created ${key(setOnly)}`, `skipped ${key(damaged)}`,
    ]));
    expect([missing, partial, profile, setOnly, old].map((url) => [...stored.keys()].filter((name) => name.startsWith(`${key(url)}.w`)).length)).toEqual([4, 4, 4, 4, 0]);
    for (const [name, content] of before) if (!name.endsWith(".webp")) expect(stored.get(name)).toBe(content);
    expect((await createMissingPhotoSizes()).filter(({ status }) => status === "created")).toEqual([]);
  });
});

describe("deleting a photo, on real records", () => {
  it("removes an unused photo and its four sizes", async () => {
    await insert("Listing", listing({ imageSrc: [photo("other")] }));
    expect(await removePhoto()).toMatchObject({ deleted: 5, failed: 0, removed: [photo()] });
    expect(deletedKeys()).toHaveLength(5);
  });

  it.each<[string, string, RawDoc]>([
    ["an old listing without the newer fields", "Listing", listing({ imageSrc: [photo()] })],
    ["a listing with null dates", "Listing", listing({ imageSrc: [photo()], archivedAt: null, mediaPurgedAt: null })],
    ["a listing whose photo list is empty but whose set images hold it", "Listing", listing({ imageSrc: [], sets: [{ images: [photo()] }] })],
    ["a listing whose photos are text", "Listing", listing({ imageSrc: photo() })],
    ["a listing with the photo in an unknown field", "Listing", listing({ imageSrc: null, gallery: { cover: { src: photo() } } })],
    ["a listing without an owner", "Listing", without(listing({ addons: [{ imageUrl: photo() }] }), "userId")],
    ["a listing whose ids are text", "Listing", listing({ _id: LISTING, userId: HOST, imageSrc: [photo()] })],
    ["another host's listing", "Listing", listing({ _id: oid(objectId()), userId: oid(OTHER), imageSrc: [photo()] })],
    ["a set", "ListingSet", { listingId: oid(LISTING), photos: [photo()] }],
    ["a set whose listing id is text", "ListingSet", { listingId: LISTING, images: [photo()] }],
    ["another listing's set", "ListingSet", { listingId: oid(objectId()), images: [photo()] }],
    ["a profile", "User", { ...user(objectId()), profileImage: photo() }],
    ["a draft", "ListingDraft", { _id: oid(HOST), values: { sets: [{ images: [photo()] }] } }],
    ["another person's draft of this listing", "ListingDraft", { _id: oid(OTHER), listingId: LISTING, values: { imageSrc: [photo()] } }],
    ["a booking", "Reservation", { listingId: oid(LISTING), selectedAddons: [{ imageUrl: photo() }] }],
    ["a booking whose listing id is text", "Reservation", { listingId: LISTING, selectedAddons: [{ imageUrl: photo() }] }],
  ])("keeps a photo used by %s", async (_name, collection, record) => {
    await insert(collection, record);
    expect(await removePhoto()).toEqual({ deleted: 0, failed: 0, removed: [] });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([oid(RESERVATION), RESERVATION])("keeps a damage claim's proof when its booking id is %j", async (reservationId) => {
    const proof = `r2-private://users/${HOST}/reservations/${RESERVATION}/damage-proof/bill.pdf`;
    await insert("AdditionalCharge", { reservationId, proof });
    expect(await removePhoto(proof)).toMatchObject({ deleted: 0, removed: [] });
    expect(send).not.toHaveBeenCalled();
  });

  it("deletes nothing when the owner's account is gone", async () => {
    await prisma.$runCommandRaw({ delete: "User", deletes: [{ q: { _id: oid(HOST) }, limit: 1 }] });
    expect(await removePhoto()).toMatchObject({ deleted: 0, failed: 1 });
    expect(send).not.toHaveBeenCalled();
  });
});

describe("abandoned draft cleanup, on real records", () => {
  it("marks, waits, deletes, and removes the photos afterwards", async () => {
    await insert("ListingDraft", draft());
    expect(await cleanUpAbandonedDrafts()).toEqual([{ id: LISTING, status: "marked" }]);
    expect((await drafts())[0]).toMatchObject({ cleanupMarkedAt: { $date: expect.any(String) } });
    expect(await cleanUpAbandonedDrafts()).toEqual([]);

    await setDraftDates({ cleanupMarkedAt: daysAgo(29) });
    expect(await cleanUpAbandonedDrafts()).toEqual([]);
    expect(await drafts()).toHaveLength(1);

    await setDraftDates({ cleanupMarkedAt: daysAgo(30) });
    expect(await cleanUpAbandonedDrafts()).toEqual([{ id: LISTING, status: "deleted" }]);
    expect(await drafts()).toEqual([]);
    expect(send).not.toHaveBeenCalled();

    await runScheduledDeletions();
    expect(deletedKeys()).toHaveLength(5);
  });

  it("leaves a draft edited in the last 90 days alone", async () => {
    await insert("ListingDraft", markedDraft({ updatedAt: daysAgo(89) }));
    expect(await cleanUpAbandonedDrafts()).toEqual([]);
    expect(await drafts()).toHaveLength(1);
  });

  it.each<[string, RawDoc]>([
    ["missing", without(markedDraft(), "updatedAt")],
    ["null", markedDraft({ updatedAt: null })],
    ["empty text", markedDraft({ updatedAt: "" })],
    ["text", markedDraft({ updatedAt: "2020-01-01" })],
    ["a number", markedDraft({ updatedAt: 0 })],
  ])("leaves a draft alone when its last edit is %s", async (_name, record) => {
    await insert("ListingDraft", record);
    expect(await cleanUpAbandonedDrafts()).toEqual([]);
    expect(await drafts()).toHaveLength(1);
    expect(scheduleQstashJob).not.toHaveBeenCalled();
  });

  it.each(["uploads", "revision", "listingId"])("leaves drafts alone when %s is missing, null or empty text", async (field) => {
    await insert("ListingDraft", without(markedDraft(), field), markedDraft({ _id: oid(OTHER), [field]: null }), markedDraft({ _id: oid(objectId()), [field]: "" }));
    expect(await cleanUpAbandonedDrafts()).toEqual([]);
    expect(await drafts()).toHaveLength(3);
  });

  it.each<[string, RawDoc]>([
    ["missing", draft()],
    ["null", draft({ cleanupMarkedAt: null })],
    ["text", draft({ cleanupMarkedAt: "yes" })],
    ["from before the 90 days ended", draft({ cleanupMarkedAt: daysAgo(180) })],
  ])("only marks when the mark is %s", async (_name, record) => {
    await insert("ListingDraft", record);
    expect(await cleanUpAbandonedDrafts()).toEqual([{ id: LISTING, status: "marked" }]);
    expect(await drafts()).toHaveLength(1);
  });

  it("starts the 90 days again when the host opens or saves a marked draft", async () => {
    await insert("ListingDraft", markedDraft());
    await openListingDraft(HOST);
    expect((await drafts())[0].cleanupMarkedAt).toBeNull();
    expect(await cleanUpAbandonedDrafts()).toEqual([]);

    await prisma.listingDraft.deleteMany({});
    await insert("ListingDraft", markedDraft());
    await saveListingDraft(HOST, listingDraftSchema.parse({ listingId: LISTING, step: "images", uploads: [], revision: 3, editorId: objectId(), values: {} }));
    expect(await cleanUpAbandonedDrafts()).toEqual([]);
    expect(await drafts()).toHaveLength(1);
  });

  it("keeps the photos of a draft that became a listing before they were due", async () => {
    await insert("ListingDraft", markedDraft());
    await cleanUpAbandonedDrafts();
    await insert("Listing", listing({ imageSrc: [photo()] }));
    await runScheduledDeletions();
    expect(send).not.toHaveBeenCalled();
  });

  const manyDrafts = (count: number) => Array.from({ length: count }, () => markedDraft({ _id: oid(objectId()), uploads: [] }));
  const manyFiles = (count: number) => [markedDraft({ uploads: Array.from({ length: count }, (_, index) => photo(String(index))) })];

  it.each<[string, RawDoc[]]>([["21 drafts", manyDrafts(21)], ["501 files", manyFiles(501)]])("stops with nothing deleted at %s", async (_name, records) => {
    await insert("ListingDraft", ...records);
    await expect(cleanUpAbandonedDrafts()).rejects.toThrow("Stopped without deleting anything");
    expect(await drafts()).toHaveLength(records.length);
    expect(scheduleQstashJob).not.toHaveBeenCalled();
  });

  it.each<[string, RawDoc[]]>([["20 drafts", manyDrafts(20)], ["500 files", manyFiles(500)]])("still runs at exactly %s", async (_name, records) => {
    await insert("ListingDraft", ...records);
    expect(await cleanUpAbandonedDrafts()).toHaveLength(records.length);
    expect(await drafts()).toEqual([]);
  });
});
