import { after, type NextRequest } from "next/server";
import { z } from "zod";

import getCurrentUser from "@/app/actions/getCurrentUser";
import { createErrorResponse, createSuccessResponse, handleRouteError, readJsonObject } from "@/lib/api-utils";
import { getClientIp } from "@/lib/http/requestMeta";
import { enforceRateLimit } from "@/lib/security/rateLimitResponse";
import { dispatchMediaDeletion, normalizeMediaRefs } from "@/lib/storage/mediaDeletion";

export const runtime = "nodejs";

const cleanupSchema = z.object({
    refs: z.array(z.unknown()).max(200, "Too many references"),
});

export async function POST(req: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser) return createErrorResponse("Unauthorized", 401);

        const limited = enforceRateLimit(
            { key: `upload-cleanup:${currentUser.id}:${getClientIp(req.headers)}`, limit: 60, windowMs: 15 * 60_000 },
            "Too many cleanup requests"
        );
        if (limited) return limited;

        const body = await readJsonObject(req, 100_000);
        if (!body.success) return body.response;
        const parsed = cleanupSchema.safeParse(body.data);
        if (!parsed.success) return createErrorResponse(parsed.error.issues[0].message, 400);

        const refs = normalizeMediaRefs(parsed.data.refs, currentUser.id);
        if (refs.length > 0) after(() => dispatchMediaDeletion({ refs, ownerId: currentUser.id }));

        return createSuccessResponse({ queued: refs.length });
    } catch (error) {
        return handleRouteError(error, "POST /api/upload/cleanup");
    }
}
