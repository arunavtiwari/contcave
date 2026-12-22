import "server-only";

import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { getPrivateDocumentBucket } from "@/lib/storage/privateDocuments";
import { r2 } from "@/lib/storage/r2";
import type { UploadPlan } from "@/lib/storage/uploadPolicy";

const UPLOAD_URL_TTL_SECONDS = 600;
const ENFORCED_HEADERS = new Set(["content-type"]);

export function presignUpload(plan: UploadPlan): Promise<string> {
    const bucket = plan.isPrivate ? getPrivateDocumentBucket() : process.env.CLOUDFLARE_R2_BUCKET_NAME;
    if (!bucket) throw new Error("Public storage bucket is not configured");

    const command = new PutObjectCommand({
        Bucket: bucket,
        Key: plan.key,
        ContentType: plan.contentType,
        ContentLength: plan.fileSize,
        CacheControl: plan.cacheControl,
    });
    return getSignedUrl(r2, command, { expiresIn: UPLOAD_URL_TTL_SECONDS, signableHeaders: ENFORCED_HEADERS });
}
