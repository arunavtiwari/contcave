import type { NextRequest } from "next/server";

import getCurrentUser from "@/app/actions/getCurrentUser";
import { ablyTokenResponse } from "@/lib/ably-server";
import { createErrorResponse, handleRouteError } from "@/lib/api-utils";
import { getClientIp } from "@/lib/http/requestMeta";
import { enforceRateLimit } from "@/lib/security/rateLimitResponse";

export const dynamic = "force-dynamic";

const TOKEN_TTL_MS = 4 * 60 * 60 * 1000;

export async function POST(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser?.id) return createErrorResponse("Unauthorized", 401);

        const limited = enforceRateLimit(
            { key: `ably-notifications:${currentUser.id}:${getClientIp(request.headers)}`, limit: 30, windowMs: 60_000 },
            "Rate limit exceeded"
        );
        if (limited) return limited;

        return await ablyTokenResponse({
            clientId: currentUser.id,
            capability: { [`notifications:${currentUser.id}`]: ["subscribe"] },
            ttlMs: TOKEN_TTL_MS,
        });
    } catch (error) {
        return handleRouteError(error, "POST /api/notifications/token");
    }
}
