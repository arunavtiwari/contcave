import type { NextRequest } from "next/server";

export function sameHostOrigin(request: NextRequest): URL | null {
    const header = request.headers.get("origin");
    if (!header) return null;

    try {
        const origin = new URL(header);
        const requestHost = (request.headers.get("host") || request.nextUrl.host).toLowerCase();
        return origin.host.toLowerCase() === requestHost ? origin : null;
    } catch {
        return null;
    }
}
