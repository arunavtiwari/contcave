import crypto from "node:crypto";

import { z } from "zod";

import { UserFacingError } from "@/lib/errors";
import { DAMAGE_PROOF_TYPES, isDamageProofFolder } from "@/lib/post-booking/damageClaim";

const IMAGE_MAX_BYTES = 15_000_000;
const VIDEO_MAX_BYTES = 250_000_000;
const DOCUMENT_MAX_BYTES = 10_000_000;

export const MAX_UPLOAD_BYTES = VIDEO_MAX_BYTES;
export const PUBLIC_CACHE_CONTROL = "public, max-age=31536000, immutable";

const UPLOAD_TYPES = new Map<string, { extensions: string[]; maxBytes: number }>([
    ["image/jpeg", { extensions: ["jpg", "jpeg"], maxBytes: IMAGE_MAX_BYTES }],
    ["image/png", { extensions: ["png"], maxBytes: IMAGE_MAX_BYTES }],
    ["image/webp", { extensions: ["webp"], maxBytes: IMAGE_MAX_BYTES }],
    ["image/avif", { extensions: ["avif"], maxBytes: IMAGE_MAX_BYTES }],
    ["image/gif", { extensions: ["gif"], maxBytes: IMAGE_MAX_BYTES }],
    ["video/mp4", { extensions: ["mp4"], maxBytes: VIDEO_MAX_BYTES }],
    ["video/webm", { extensions: ["webm"], maxBytes: VIDEO_MAX_BYTES }],
    ["video/quicktime", { extensions: ["mov"], maxBytes: VIDEO_MAX_BYTES }],
    ["application/pdf", { extensions: ["pdf"], maxBytes: DOCUMENT_MAX_BYTES }],
]);

const COMPLIANCE_FOLDER_PATTERN = /^listings\/[a-f\d]{24}\/compliance(?:\/|$)/i;
const BILLING_FOLDER_PATTERN = /^(?:billing|invoices)(?:\/|$)/i;

const uploadRequestSchema = z.object({
    filename: z.string().min(1).max(255).regex(/^[^/\\]+$/),
    contentType: z.string().min(1).toLowerCase(),
    fileSize: z.number().int().positive(),
    folder: z.string()
        .regex(/^[a-zA-Z0-9][a-zA-Z0-9/_-]{0,240}$/)
        .refine((folder) => !folder.endsWith("/") && !BILLING_FOLDER_PATTERN.test(folder))
        .default("uploads"),
    access: z.enum(["public", "private"]).default("public"),
});

export type UploadPlan = {
    key: string;
    contentType: string;
    fileSize: number;
    isPrivate: boolean;
    cacheControl: string;
};

function isPrivateUploadAllowed(folder: string, contentType: string) {
    if (isDamageProofFolder(folder)) return (DAMAGE_PROOF_TYPES as readonly string[]).includes(contentType);
    return contentType === "application/pdf" && COMPLIANCE_FOLDER_PATTERN.test(folder);
}

export function planUpload(userId: string, input: unknown): UploadPlan {
    const parsed = uploadRequestSchema.safeParse(input);
    if (!parsed.success) throw new UserFacingError("Invalid upload request");
    const { filename, contentType, fileSize, folder, access } = parsed.data;

    const extension = filename.split(".").pop()?.toLowerCase() ?? "";
    const type = UPLOAD_TYPES.get(contentType);
    if (!type?.extensions.includes(extension)) throw new UserFacingError("Unsupported file type");
    if (fileSize > type.maxBytes) throw new UserFacingError("File exceeds the upload size limit", 413);

    const isPrivate = access === "private";
    if (isPrivate && !isPrivateUploadAllowed(folder, contentType)) {
        throw new UserFacingError("Private uploads are limited to listing compliance PDFs and damage bills or quotes");
    }

    return {
        key: `users/${userId}/${folder}/${crypto.randomBytes(16).toString("hex")}.${extension}`,
        contentType,
        fileSize,
        isPrivate,
        cacheControl: isPrivate ? "private, no-store" : PUBLIC_CACHE_CONTROL,
    };
}
