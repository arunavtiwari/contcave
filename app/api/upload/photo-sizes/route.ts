import type { NextRequest } from "next/server";
import { z } from "zod";

import getCurrentUser from "@/app/actions/getCurrentUser";
import { createErrorResponse, createSuccessResponse, handleRouteError, readJsonObject } from "@/lib/api-utils";
import { isE2eEffectDisabled } from "@/lib/e2e-guards";
import { getClientIp } from "@/lib/http/requestMeta";
import { enforceRateLimit } from "@/lib/security/rateLimitResponse";
import { createPhotoSizesOrRetryLater } from "@/lib/storage/createPhotoSizes";
import { ownedPhotoKey } from "@/lib/storage/mediaCleanup";

export const runtime = "nodejs";
export const maxDuration = 300;

const PHOTO_LIMIT_PER_WINDOW = 600;

const requestSchema = z.object({ url: z.string().min(1).max(2_000) });

export async function POST(req: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) return createErrorResponse("Unauthorized", 401);

        const limited = enforceRateLimit(
            {
                key: `upload-photo-sizes:${currentUser.id}:${getClientIp(req.headers)}`,
                limit: PHOTO_LIMIT_PER_WINDOW,
                windowMs: 15 * 60_000,
            },
            "Too many upload requests"
        );
        if (limited) return limited;

        const body = await readJsonObject(req, 10_000);
        if (!body.success) return body.response;
        const parsed = requestSchema.safeParse(body.data);
        if (!parsed.success) return createErrorResponse("Invalid photo", 400);

        if (isE2eEffectDisabled("E2E_DISABLE_R2_UPLOAD")) return createSuccessResponse({ created: false });

        const key = ownedPhotoKey(parsed.data.url, currentUser.id);
        if (!key) return createErrorResponse("Invalid photo", 400);

        return createSuccessResponse({ created: await createPhotoSizesOrRetryLater(key) });
    } catch (error) {
        return handleRouteError(error, "POST /api/upload/photo-sizes");
    }
}
