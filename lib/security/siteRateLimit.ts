type VisitorRecord = {
    count: number;
    resetTime: number;
    blockedUntil?: number;
};

export type SiteRateLimitResult = {
    allowed: boolean;
    remaining: number;
    resetTime: number;
    blockedUntil?: number;
};

export const SITE_RATE_LIMIT = {
    windowMs: 60 * 1000,
    maxRequests: 100,
    blockDurationMs: 15 * 60 * 1000,
} as const;

const MAX_TRACKED_VISITORS = 10_000;

const visitors = new Map<string, VisitorRecord>();
let lastSweepAt = 0;

function sweepExpired(now: number): void {
    if (visitors.size <= MAX_TRACKED_VISITORS || now - lastSweepAt < SITE_RATE_LIMIT.windowMs) return;
    lastSweepAt = now;
    for (const [ip, record] of visitors) {
        if (record.resetTime < now && (record.blockedUntil ?? 0) < now) visitors.delete(ip);
    }
}

export function unlimitedRequest(now = Date.now()): SiteRateLimitResult {
    return { allowed: true, remaining: SITE_RATE_LIMIT.maxRequests, resetTime: now + SITE_RATE_LIMIT.windowMs };
}

export function checkSiteRateLimit(ip: string, now = Date.now()): SiteRateLimitResult {
    sweepExpired(now);

    const record = visitors.get(ip);
    if (record?.blockedUntil && record.blockedUntil > now) {
        return { allowed: false, remaining: 0, resetTime: record.resetTime, blockedUntil: record.blockedUntil };
    }

    if (!record || record.resetTime < now) {
        const resetTime = now + SITE_RATE_LIMIT.windowMs;
        visitors.set(ip, { count: 1, resetTime });
        return { allowed: true, remaining: SITE_RATE_LIMIT.maxRequests - 1, resetTime };
    }

    if (record.count >= SITE_RATE_LIMIT.maxRequests) {
        record.blockedUntil = now + SITE_RATE_LIMIT.blockDurationMs;
        return { allowed: false, remaining: 0, resetTime: record.resetTime, blockedUntil: record.blockedUntil };
    }

    record.count += 1;
    return { allowed: true, remaining: SITE_RATE_LIMIT.maxRequests - record.count, resetTime: record.resetTime };
}
