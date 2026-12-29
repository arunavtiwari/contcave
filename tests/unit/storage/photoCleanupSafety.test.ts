import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DAY_MS } from "@/lib/time";

import { date, FakeCollection, oid } from "../../support/fakeMongo";

const { db, scheduleQstashJob, send } = vi.hoisted(() => ({
  db: {} as Record<string, FakeCollection>,
  scheduleQstashJob: vi.fn(),
  send: vi.fn(),
}));

vi.mock("@/lib/prismadb", () => ({ default: db }));
vi.mock("@/lib/cron/qstash", () => ({ scheduleQstashJob }));
vi.mock("@/lib/storage/r2", () => ({ r2: { send } }));

const { cleanUpAbandonedDrafts, deleteListingDraft, openListingDraft } = await import("@/lib/listing/drafts");
const { executeMediaDeletion } = await import("@/lib/storage/mediaDeletion");

const id = (digit: string) => digit.repeat(24);
const HOST = id("a");
const OTHER = id("b");
const LISTING = id("c");
const RESERVATION = id("d");
const NOW = new Date("2026-12-28T10:00:00.000Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

const url = (path: string) => `https://assets.contcave.com/${path}`;
const PHOTO = url(`users/${HOST}/listings/${LISTING}/media/main/one.jpg`);
const PHOTO_KEY = PHOTO.slice("https://assets.contcave.com/".length);

const deletedKeys = () => send.mock.calls.flatMap(([command]) => command.input.Delete.Objects.map(({ Key }: { Key: string }) => Key));
const deletePhoto = (ref = PHOTO, ownerId = HOST) => executeMediaDeletion({ refs: [ref], ownerId });

const addDraft = (over: Record<string, unknown> = {}) => {
  const draft = { _id: oid(HOST), listingId: oid(LISTING), step: "images", values: {}, uploads: [PHOTO], revision: 3, updatedAt: date(daysAgo(200)), ...over };
  db.listingDraft.docs.push(draft);
  return draft as Record<string, unknown>;
};
const markedDraft = (over: Record<string, unknown> = {}) => addDraft({ cleanupMarkedAt: date(daysAgo(31)), ...over });

/** Runs the deletions the cleanup scheduled for a day later, as QStash would. */
const runScheduledDeletions = async () => {
  for (const [{ refs, ownerId, sourceId }] of scheduleQstashJob.mock.calls) await executeMediaDeletion({ refs, ownerId, sourceId });
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("NEXT_PUBLIC_CLOUDFLARE_PUBLIC_URL", "https://assets.contcave.com");
  vi.stubEnv("CLOUDFLARE_R2_BUCKET_NAME", "public-bucket");
  vi.stubEnv("CLOUDFLARE_R2_PRIVATE_BUCKET_NAME", "private-bucket");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  for (const name of ["listing", "listingSet", "user", "reservation", "additionalCharge"]) db[name] = new FakeCollection();
  db.listingDraft = new FakeCollection("userId");
  db.user.docs.push({ _id: oid(HOST) }, { _id: oid(OTHER) });
  scheduleQstashJob.mockReset().mockResolvedValue({ messageId: "m" });
  send.mockReset().mockResolvedValue({});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("deleting a photo", () => {
  it("removes an unused photo and its four sizes", async () => {
    expect(await deletePhoto()).toMatchObject({ deleted: 5, failed: 0, removed: [PHOTO] });
    expect(deletedKeys()).toEqual([PHOTO_KEY, ...[320, 640, 1080, 1920].map((width) => `${PHOTO_KEY}.w${width}.webp`)]);
  });

  const listing = (fields: object) => ({ _id: oid(LISTING), userId: oid(HOST), ...fields });
  it.each<[string, string, object]>([
    ["an old listing without any of the newer fields", "listing", listing({ imageSrc: [PHOTO] })],
    ["an archived listing with null dates", "listing", listing({ imageSrc: [PHOTO], archivedAt: null, mediaPurgedAt: null })],
    ["a listing whose photos are text instead of a list", "listing", listing({ imageSrc: PHOTO })],
    ["a listing that keeps the photo in an unknown field", "listing", listing({ imageSrc: null, gallery: { cover: { src: PHOTO } } })],
    ["a listing that stores the path without the address", "listing", listing({ cover: PHOTO_KEY })],
    ["a listing whose owner is missing", "listing", { _id: oid(LISTING), addons: [{ imageUrl: PHOTO }] }],
    ["a listing whose ids are plain text", "listing", { _id: LISTING, userId: HOST, equipment: [{ image: PHOTO }] }],
    ["another host's listing", "listing", { _id: oid(id("e")), userId: oid(OTHER), imageSrc: [PHOTO] }],
    ["a set", "listingSet", { _id: oid(id("e")), listingId: oid(LISTING), photos: [PHOTO] }],
    ["another listing's set", "listingSet", { _id: oid(id("e")), listingId: oid(id("f")), images: [PHOTO] }],
    ["a profile", "user", { _id: oid(id("e")), profileImage: PHOTO }],
    ["a draft", "listingDraft", { _id: oid(HOST), values: { sets: [{ images: [PHOTO] }] } }],
    ["a booking's add-ons", "reservation", { _id: oid(RESERVATION), listingId: oid(LISTING), selectedAddons: [{ imageUrl: PHOTO }] }],
  ])("keeps a photo used by %s", async (_name, collection, record) => {
    db[collection].docs.push(record as Record<string, unknown>);
    expect(await deletePhoto()).toEqual({ deleted: 0, failed: 0, removed: [] });
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps a damage claim's proof", async () => {
    const proof = `r2-private://users/${HOST}/reservations/${RESERVATION}/damage-proof/bill.pdf`;
    db.additionalCharge.docs.push({ _id: oid(id("e")), reservationId: oid(RESERVATION), proof });
    expect(await deletePhoto(proof)).toMatchObject({ deleted: 0, removed: [] });
    expect(send).not.toHaveBeenCalled();
  });

  it.each(["listing", "listingSet", "user", "listingDraft", "reservation", "additionalCharge"])("deletes nothing when reading %s fails or returns nonsense", async (collection) => {
    db[collection].findRaw = async () => { throw new Error("database is down"); };
    expect(await deletePhoto()).toEqual({ deleted: 0, failed: 1, removed: [] });
    db[collection].findRaw = async () => null;
    expect(await deletePhoto()).toEqual({ deleted: 0, failed: 1, removed: [] });
    expect(send).not.toHaveBeenCalled();
  });

  it("deletes nothing when the owner's account isn't found", async () => {
    db.user.docs = [];
    expect(await deletePhoto()).toMatchObject({ deleted: 0, failed: 1 });
    expect(send).not.toHaveBeenCalled();
  });

  it("never touches another host's file, a site asset or a bad value", async () => {
    const foreign = url(`users/${OTHER}/listings/${LISTING}/media/main/one.jpg`);
    await executeMediaDeletion({ refs: [foreign, url("brand/logo.png"), "https://example.com/users/x.jpg", "", null, 5, {}], ownerId: HOST });
    expect(send).not.toHaveBeenCalled();
  });
});

describe("abandoned draft cleanup", () => {
  it("marks first, deletes at least 30 days later, and removes the photos a day after that", async () => {
    const draft = addDraft();
    expect(await cleanUpAbandonedDrafts()).toEqual([{ id: LISTING, status: "marked" }]);
    expect(draft).toMatchObject({ cleanupMarkedAt: date(NOW), updatedAt: date(daysAgo(200)) });

    vi.setSystemTime(NOW.getTime() + 29 * DAY_MS);
    expect(await cleanUpAbandonedDrafts()).toEqual([]);
    expect(db.listingDraft.docs).toHaveLength(1);

    vi.setSystemTime(NOW.getTime() + 30 * DAY_MS);
    expect(await cleanUpAbandonedDrafts()).toEqual([{ id: LISTING, status: "deleted" }]);
    expect(send).not.toHaveBeenCalled();
    expect(scheduleQstashJob).toHaveBeenCalledExactlyOnceWith({ job: "delete-media", refs: [PHOTO], ownerId: HOST }, new Date(NOW.getTime() + 31 * DAY_MS));

    await runScheduledDeletions();
    expect(deletedKeys()).toContain(PHOTO_KEY);
  });

  it("does nothing the second time", async () => {
    markedDraft();
    await cleanUpAbandonedDrafts();
    expect(await cleanUpAbandonedDrafts()).toEqual([]);
    expect(scheduleQstashJob).toHaveBeenCalledTimes(1);
  });

  it("starts the 90 days again when the host opens a marked draft", async () => {
    markedDraft();
    await openListingDraft(HOST);
    expect(await cleanUpAbandonedDrafts()).toEqual([]);
    expect(db.listingDraft.docs[0]).toMatchObject({ cleanupMarkedAt: null, updatedAt: date(NOW) });
  });

  it.each<[string, Record<string, unknown>]>([
    ["missing", { updatedAt: undefined }],
    ["null", { updatedAt: null }],
    ["text", { updatedAt: "2020-01-01" }],
    ["a number", { updatedAt: 0 }],
  ])("leaves a draft alone when its last edit is %s", async (_name, over) => {
    const draft = markedDraft(over);
    expect(await cleanUpAbandonedDrafts()).toEqual([]);
    expect(db.listingDraft.docs).toEqual([draft]);
  });

  it.each(["uploads", "revision", "listingId"])("leaves a draft alone when %s is missing or null", async (field) => {
    markedDraft({ [field]: undefined });
    markedDraft({ _id: oid(OTHER), [field]: null });
    expect(await cleanUpAbandonedDrafts()).toEqual([]);
    expect(db.listingDraft.docs).toHaveLength(2);
  });

  it.each<[string, unknown]>([
    ["null", null],
    ["text", "yes"],
    ["older than the last 90 days allow", date(daysAgo(180))],
    ["in the future", date(daysAgo(-5))],
  ])("only marks again when the mark is %s", async (_name, cleanupMarkedAt) => {
    addDraft({ cleanupMarkedAt });
    expect(await cleanUpAbandonedDrafts()).toEqual([{ id: LISTING, status: "marked" }]);
    expect(db.listingDraft.docs[0].cleanupMarkedAt).toEqual(date(NOW));
  });

  it.each([addDraft, markedDraft])("leaves a draft alone when the host saves or opens it while the job runs", async (add) => {
    const draft = add();
    const read = db.listingDraft.findRaw;
    db.listingDraft.findRaw = async (query) => {
      const found = await read(query);
      Object.assign(draft, { revision: 4, updatedAt: date(NOW), cleanupMarkedAt: null });
      return found;
    };
    expect(await cleanUpAbandonedDrafts()).toEqual([{ id: LISTING, status: "skipped" }]);
    expect(db.listingDraft.docs).toEqual([draft]);
    expect(draft.cleanupMarkedAt).toBeNull();
    expect(scheduleQstashJob).not.toHaveBeenCalled();
  });

  it("keeps the photos of a draft that became a listing before they were due", async () => {
    markedDraft();
    await cleanUpAbandonedDrafts();
    db.listing.docs.push({ _id: oid(LISTING), userId: oid(HOST), imageSrc: [PHOTO] });
    await runScheduledDeletions();
    expect(send).not.toHaveBeenCalled();
  });

  it("only ever asks for files in that host's own draft folder", async () => {
    const outside = [
      url(`users/${OTHER}/listings/${LISTING}/media/main/two.jpg`),
      url(`users/${HOST}/listings/${id("e")}/media/main/three.jpg`),
      url(`users/${HOST}/profiles/me.jpg`),
      url(`users/${HOST}/listings/${LISTING}/../${id("e")}/four.jpg`),
    ];
    markedDraft({ uploads: [...outside, PHOTO] });
    await cleanUpAbandonedDrafts();
    expect(scheduleQstashJob.mock.calls[0][0].refs).toEqual([PHOTO]);
  });

  it.each<[string, () => void]>([
    ["21 drafts", () => Array.from({ length: 21 }, (_, index) => markedDraft({ _id: oid((index + 1).toString(16).padStart(24, "0")) }))],
    ["501 files", () => markedDraft({ uploads: Array.from({ length: 501 }, (_, index) => PHOTO.replace("one", String(index))) })],
  ])("stops and deletes nothing when %s are due at once", async (_name, fill) => {
    fill();
    const before = db.listingDraft.docs.length;
    await expect(cleanUpAbandonedDrafts()).rejects.toThrow("Stopped without deleting anything");
    expect(db.listingDraft.docs).toHaveLength(before);
    expect(scheduleQstashJob).not.toHaveBeenCalled();
  });

  it("deletes nothing when the database can't be read", async () => {
    markedDraft();
    db.listingDraft.findRaw = async () => ({ unexpected: true });
    await expect(cleanUpAbandonedDrafts()).rejects.toThrow("unexpected result");
    expect(scheduleQstashJob).not.toHaveBeenCalled();
  });
});

describe("starting a draft over", () => {
  it("leaves the photos in storage when their delayed deletion can't be scheduled", async () => {
    scheduleQstashJob.mockResolvedValue(null);
    addDraft();
    await deleteListingDraft(HOST, LISTING);
    expect(send).not.toHaveBeenCalled();
  });
});
