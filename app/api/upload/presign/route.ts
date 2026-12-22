import { type NextRequest, NextResponse } from "next/server";

import getCurrentUser from "@/app/actions/getCurrentUser";
import { createErrorResponse, handleRouteError, readJsonObject } from "@/lib/api-utils";
import { isE2eEffectDisabled } from "@/lib/e2e-guards";
import { getClientIp } from "@/lib/http/requestMeta";
import { enforceRateLimit } from "@/lib/security/rateLimitResponse";
import { presignUpload } from "@/lib/storage/presignUpload";
import { toPrivateDocumentRef } from "@/lib/storage/privateDocuments";
import { MAX_UPLOAD_BYTES, planUpload } from "@/lib/storage/uploadPolicy";

const E2E_PUBLIC_BASE_URL = "https://assets.contcave.com/e2e";
const PRESIGN_LIMIT_PER_WINDOW = 2_000;

export async function PUT(req: NextRequest) {
    if (!isE2eEffectDisabled("E2E_DISABLE_R2_UPLOAD")) return new NextResponse("Not Found", { status: 404 });

    const currentUser = await getCurrentUser();
    if (!currentUser) return createErrorResponse("Unauthorized", 401);

    const contentLength = Number(req.headers.get("content-length") || 0);
    if (!Number.isFinite(contentLength) || contentLength < 0 || contentLength > MAX_UPLOAD_BYTES) {
        return createErrorResponse("Invalid upload size", 413);
    }

    return new NextResponse(null, { status: 204 });
}

export async function POST(req: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) return createErrorResponse("Unauthorized", 401);

        const limited = enforceRateLimit(
            {
                key: `upload-presign:${currentUser.id}:${getClientIp(req.headers)}`,
                limit: PRESIGN_LIMIT_PER_WINDOW,
                windowMs: 15 * 60_000,
            },
            "Too many upload requests"
        );
        if (limited) return limited;

        const body = await readJsonObject(req, 10_000);
        if (!body.success) return body.response;

        const plan = planUpload(currentUser.id, body.data);
        const simulated = isE2eEffectDisabled("E2E_DISABLE_R2_UPLOAD");
        const publicBaseUrl = simulated
            ? E2E_PUBLIC_BASE_URL
            : process.env.NEXT_PUBLIC_CLOUDFLARE_PUBLIC_URL?.replace(/\/$/, "");
        if (!plan.isPrivate && !publicBaseUrl) return createErrorResponse("Storage is not configured", 500);

        return NextResponse.json({
            url: simulated ? new URL("/api/upload/presign", req.url).toString() : await presignUpload(plan),
            publicUrl: plan.isPrivate ? undefined : `${publicBaseUrl}/${plan.key}`,
            objectRef: plan.isPrivate ? toPrivateDocumentRef(plan.key) : undefined,
            key: plan.key,
            cacheControl: plan.cacheControl,
        });
    } catch (error) {
        return handleRouteError(error, "POST /api/upload/presign");
    }
}
