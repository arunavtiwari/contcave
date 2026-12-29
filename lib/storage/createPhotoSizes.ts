import "server-only";

import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";

import { scheduleQstashJob } from "@/lib/cron/qstash";
import { UserFacingError } from "@/lib/errors";
import { rateLimit } from "@/lib/security/rateLimit";
import { PHOTO_WIDTHS, photoSizeOf, type PhotoWidth, UNREADABLE_PHOTO_STATUS } from "@/lib/storage/photoSizes";
import { r2 } from "@/lib/storage/r2";
import { PUBLIC_CACHE_CONTROL } from "@/lib/storage/uploadPolicy";

const WEBP_QUALITY = 75;
/** Above today's upload limit, because photos stored before that limit existed reach 36 MB. */
const MAX_STORED_BYTES = 50_000_000;
const PHOTO_FORMATS = new Set<string | undefined>(["jpeg", "png", "webp", "heif"]);
const MAX_PIXELS = 100_000_000;
/** AVIF can only be unpacked whole, which takes far more memory than the other formats. */
const MAX_AVIF_PIXELS = 50_000_000;
const LARGE_PHOTO_PIXELS = 25_000_000;
const READ_ATTEMPTS = 3;
const RETRY_DELAY_MS = 60_000;
const DAILY_RETRIES = { key: "photo-sizes-retry", limit: 50, windowMs: 24 * 60 * 60_000 };

/** The storage client retries failed requests, but not a connection that drops while the photo is downloading. */
async function readPhoto(bucket: string, key: string, attempt = 1): Promise<Uint8Array> {
    const { Body, ContentLength } = await r2.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!Body) throw new Error("Photo body is unavailable");
    if (ContentLength !== undefined && ContentLength > MAX_STORED_BYTES) {
        throw new UserFacingError("File exceeds the upload size limit", 413);
    }
    try {
        return await Body.transformToByteArray();
    } catch (error) {
        if (attempt === READ_ATTEMPTS) throw error;
        return readPhoto(bucket, key, attempt + 1);
    }
}

let previous: Promise<unknown> = Promise.resolve();

/** One photo at a time per server: photos sent together would otherwise need more memory than a function has. */
function whenIdle<T>(work: () => Promise<T>): Promise<T> {
    const result = previous.then(work);
    previous = result.catch(() => undefined);
    return result;
}

/** A photo the browser couldn't shrink is unpacked once, because doing it for every size needs more memory than a function has. */
async function openPhoto(photo: Uint8Array) {
    const image = sharp(photo, { limitInputPixels: false }).autoOrient();
    const { width, height, format } = await image.metadata();
    if (!PHOTO_FORMATS.has(format)) throw new Error(`Not a photo format: ${format}`);
    const pixels = width * height;
    if (pixels > (format === "heif" ? MAX_AVIF_PIXELS : MAX_PIXELS)) throw new UserFacingError("This photo is too large to resize", 413);
    if (pixels <= LARGE_PHOTO_PIXELS) return image;

    const { data, info } = await image.resize({ width: Math.max(...PHOTO_WIDTHS), withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
    return sharp(data, { raw: info });
}

async function renderPhotoSizes(photo: Uint8Array) {
    try {
        const image = await openPhoto(photo);
        const sizes: { width: PhotoWidth; body: Buffer }[] = [];
        for (const width of PHOTO_WIDTHS) {
            sizes.push({ width, body: await image.clone().resize({ width, withoutEnlargement: true }).webp({ quality: WEBP_QUALITY }).toBuffer() });
        }
        return sizes;
    } catch (error) {
        if (error instanceof UserFacingError) throw error;
        console.error("[PhotoSizes] Photo could not be read", error);
        throw new UserFacingError("This photo couldn't be read. Please try another file", UNREADABLE_PHOTO_STATUS);
    }
}

export async function createPhotoSizes(key: string): Promise<void> {
    const bucket = process.env.CLOUDFLARE_R2_BUCKET_NAME;
    if (!bucket) throw new Error("Public storage bucket is not configured");

    const photo = await readPhoto(bucket, key);
    const sizes = await whenIdle(() => renderPhotoSizes(photo));
    await Promise.all(sizes.map(({ width, body }) => r2.send(new PutObjectCommand({
        Bucket: bucket,
        Key: photoSizeOf(key, width),
        Body: body,
        ContentType: "image/webp",
        CacheControl: PUBLIC_CACHE_CONTROL,
    }))));
}

/** Fails only for a file that isn't a readable photo. Otherwise the site shows the original until the sizes exist. */
export async function createPhotoSizesOrRetryLater(photoKey: string): Promise<boolean> {
    try {
        await createPhotoSizes(photoKey);
        return true;
    } catch (error) {
        if (error instanceof UserFacingError && error.status === UNREADABLE_PHOTO_STATUS) throw error;
        console.error("[PhotoSizes] Sizes were not created with the upload", { photoKey, error });
        if (!(error instanceof UserFacingError) && rateLimit(DAILY_RETRIES).allowed) {
            await scheduleQstashJob({ job: "create-photo-sizes", photoKey }, new Date(Date.now() + RETRY_DELAY_MS));
        }
        return false;
    }
}
