import type { NextResponse } from "next/server";

import { createErrorResponse } from "@/lib/api-utils";
import { formatRetryAfterMs, rateLimit } from "@/lib/security/rateLimit";

export function rateLimitedResponse(resetAt: number, message: string): NextResponse {
    const response = createErrorResponse(message, 429);
    response.headers.set("Retry-After", formatRetryAfterMs(resetAt));
    response.headers.set("Cache-Control", "no-store");
    return response;
}

export function enforceRateLimit(
    options: { key: string; limit: number; windowMs: number },
    message: string
): NextResponse | null {
    const { allowed, resetAt } = rateLimit(options);
    return allowed ? null : rateLimitedResponse(resetAt, message);
}
