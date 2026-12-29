import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const { scheduleQstashJob, send } = vi.hoisted(() => ({ scheduleQstashJob: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/cron/qstash", () => ({ scheduleQstashJob }));
vi.mock("@/lib/storage/r2", () => ({ r2: { send } }));

const { createPhotoSizes, createPhotoSizesOrRetryLater } = await import("@/lib/storage/createPhotoSizes");
const { deleteStoredMedia, ownedPhotoKey } = await import("@/lib/storage/mediaCleanup");
const { allPhotoSizesOf, photoWidthFor } = await import("@/lib/storage/photoSizes");

const OWNER = "a".repeat(24);
const OTHER = "b".repeat(24);
const BASE = "https://assets.example.test";
const MEDIA_FOLDER = `users/${OWNER}/listings/${"c".repeat(24)}/media/main`;

type StoredInput = { Key: string; Body: Buffer; ContentType: string; CacheControl: string };
type StorageCommand = { constructor: { name: string }; input: StoredInput };

const storedPhotos = new Map<string, Uint8Array>();

const storedLengths = new Map<string, number>();

const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#884422" } }).jpeg();

const newKey = () => `${MEDIA_FOLDER}/${crypto.randomUUID()}.jpg`;

const storePhoto = (bytes: Uint8Array) => {
  const key = newKey();
  storedPhotos.set(key, bytes);
  return key;
};

const storage = async ({ constructor, input }: StorageCommand) => {
  if (constructor.name !== "GetObjectCommand") return {};
  const bytes = storedPhotos.get(input.Key);
  if (!bytes) throw new Error("storage is down");
  return { ContentLength: storedLengths.get(input.Key) ?? bytes.byteLength, Body: { transformToByteArray: async () => bytes } };
};

const written = (key: string) =>
  send.mock.calls
    .map(([command]) => command as StorageCommand)
    .filter(({ constructor, input }) => constructor.name === "PutObjectCommand" && input.Key.startsWith(key))
    .map(({ input }) => input);

const writtenWidths = (key: string) => Promise.all(written(key).map(async ({ Body }) => (await sharp(Body).metadata()).width));

describe("photo sizes", () => {
  beforeAll(() => {
    send.mockImplementation(storage);
    vi.stubEnv("CLOUDFLARE_R2_BUCKET_NAME", "public-bucket");
    vi.stubEnv("CLOUDFLARE_R2_PRIVATE_BUCKET_NAME", "private-bucket");
    vi.stubEnv("NEXT_PUBLIC_CLOUDFLARE_PUBLIC_URL", BASE);
  });
  afterAll(() => vi.unstubAllEnvs());

  it("serves the smallest size that covers the requested width", () => {
    expect([48, 320, 321, 1080, 1081, 4000].map(photoWidthFor)).toEqual([320, 320, 640, 1080, 1920, 1920]);
  });

  it("stores four WebP sizes next to the original and leaves the original alone", async () => {
    const key = storePhoto(await photo(2560, 40).toBuffer());
    await createPhotoSizes(key);

    expect(written(key).map(({ Key }) => Key)).toEqual(allPhotoSizesOf(key));
    expect(await writtenWidths(key)).toEqual([320, 640, 1080, 1920]);
    expect(written(key).every(({ ContentType, CacheControl }) => ContentType === "image/webp" && CacheControl.includes("immutable"))).toBe(true);
  });

  it("downloads a photo again when the connection drops midway, and gives up after 3 tries", async () => {
    const key = storePhoto(await photo(400, 40).toBuffer());
    const dropped = { Body: { transformToByteArray: async () => { throw new Error("aborted"); } } };
    send.mockResolvedValueOnce(dropped).mockResolvedValueOnce(dropped);
    await createPhotoSizes(key);
    expect(written(key)).toHaveLength(4);

    const lost = storePhoto(await photo(400, 40).toBuffer());
    send.mockResolvedValueOnce(dropped).mockResolvedValueOnce(dropped).mockResolvedValueOnce(dropped);
    await expect(createPhotoSizes(lost)).rejects.toThrow("aborted");
    expect(written(lost)).toEqual([]);
  });

  it("never enlarges a small photo", async () => {
    const key = storePhoto(await photo(800, 40).toBuffer());
    await createPhotoSizes(key);
    expect(await writtenWidths(key)).toEqual([320, 640, 800, 800]);
  });

  it.each([[640, 320], [8000, 4000]])("keeps %i x %i phone photos upright", async (stored, across) => {
    const key = storePhoto(await photo(stored, across).withMetadata({ orientation: 6 }).toBuffer());
    await createPhotoSizes(key);
    const { width, height } = await sharp(written(key)[0].Body).metadata();
    expect([width, height]).toEqual([320, 640]);
    expect((await writtenWidths(key)).at(-1)).toBe(Math.min(across, 1920));
  });

  it("finishes photos sent together, even when one of them is broken", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const [first, broken, last] = [storePhoto(await photo(800, 40).toBuffer()), storePhoto(Buffer.from("not a photo")), storePhoto(await photo(800, 40).toBuffer())];
    const results = await Promise.allSettled([first, broken, last].map(createPhotoSizes));
    expect(results.map(({ status }) => status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
    expect([first, broken, last].map((key) => written(key).length)).toEqual([4, 0, 4]);
  });

  it("still shrinks an old photo above today's upload limit, but not a file too large to open safely", async () => {
    const [old, tooLarge] = [storePhoto(await photo(800, 40).toBuffer()), storePhoto(await photo(800, 40).toBuffer())];
    storedLengths.set(old, 35_561_853).set(tooLarge, 60_000_000);
    await createPhotoSizes(old);
    expect(written(old)).toHaveLength(4);
    await expect(createPhotoSizes(tooLarge)).rejects.toThrow("size limit");
    expect(written(tooLarge)).toEqual([]);
  });

  it("keeps only the original of a photo with too many pixels", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const claimsToBeHuge = await sharp({ create: { width: 10, height: 10, channels: 3, background: "red" } }).png().toBuffer();
    claimsToBeHuge.writeUInt32BE(60_000, 16);
    claimsToBeHuge.writeUInt32BE(60_000, 20);
    const key = storePhoto(claimsToBeHuge);
    expect(await createPhotoSizesOrRetryLater(key)).toBe(false);
    expect(written(key)).toEqual([]);
  });

  it.each(["not a photo", '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'])("rejects a file that isn't a photo without storing anything: %s", async (content) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const key = storePhoto(Buffer.from(content));
    await expect(createPhotoSizes(key)).rejects.toThrow("couldn't be read");
    expect(written(key)).toEqual([]);
  });

  it("retries later when storage fails, but not for a file that can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const unreachable = newKey();
    expect(await createPhotoSizesOrRetryLater(unreachable)).toBe(false);
    await expect(createPhotoSizesOrRetryLater(storePhoto(Buffer.from("not a photo")))).rejects.toMatchObject({ status: 422 });
    expect(scheduleQstashJob.mock.calls.map(([payload]) => payload)).toEqual([{ job: "create-photo-sizes", photoKey: unreachable }]);
  });

  it("only resizes the user's own public photos", () => {
    const key = newKey();
    expect(ownedPhotoKey(`${BASE}/${key}`, OWNER)).toBe(key);
    expect(ownedPhotoKey(`${BASE}/${key}`, OTHER)).toBeNull();
    expect(ownedPhotoKey(`https://elsewhere.test/${key}`, OWNER)).toBeNull();
    expect(ownedPhotoKey(`${BASE}/users/${OWNER}/tour.mp4`, OWNER)).toBeNull();
  });

  it("deletes every size with the photo, and a video on its own", async () => {
    const key = newKey();
    const video = `users/${OWNER}/tour.mp4`;
    await deleteStoredMedia([`${BASE}/${key}`, `${BASE}/${video}`], [OWNER]);
    const deleted = send.mock.calls
      .filter(([command]) => command.constructor.name === "DeleteObjectsCommand")
      .flatMap(([command]) => command.input.Delete.Objects.map(({ Key }: { Key: string }) => Key));
    expect(deleted).toEqual([key, ...allPhotoSizesOf(key), video]);
  });
});
