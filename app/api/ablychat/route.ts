import { after, type NextRequest } from "next/server";
import { z } from "zod";

import getCurrentUser from "@/app/actions/getCurrentUser";
import { ablyTokenResponse } from "@/lib/ably-server";
import { createErrorResponse, handleRouteError } from "@/lib/api-utils";
import { getAuthorizedChatReservation } from "@/lib/chat/reservation";
import { getClientIp, getUserAgent } from "@/lib/http/requestMeta";
import { auditService } from "@/lib/security/audit";
import { enforceRateLimit } from "@/lib/security/rateLimitResponse";
import { objectIdSchema } from "@/schemas/common";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ROUTE = "/api/ablychat";
const MAX_BODY_CHARS = 5_000;
const TOKEN_TTL_MS = 60 * 60 * 1000;

const reservationTokenRequestSchema = z.object({ reservationId: objectIdSchema });

function parseTokenRequest(rawBody: string, contentType: string): unknown {
  if (rawBody.length > MAX_BODY_CHARS) return null;
  if (!contentType.includes("application/json")) return Object.fromEntries(new URLSearchParams(rawBody));
  try {
    return JSON.parse(rawBody);
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser?.id) return createErrorResponse("Unauthorized", 401);

    const parsed = reservationTokenRequestSchema.safeParse(
      parseTokenRequest(await request.text(), request.headers.get("content-type") || "")
    );
    if (!parsed.success) return createErrorResponse("Invalid reservation ID", 400);

    const { reservationId } = parsed.data;
    const ipAddress = getClientIp(request.headers);
    const reportSuspicious = (reason: string) =>
      after(() => auditService.logSuspiciousActivity(currentUser.id, reason, { ipAddress, reservationId, route: ROUTE }));

    const limited = enforceRateLimit(
      { key: `ablychat:${currentUser.id}:${ipAddress}`, limit: 20, windowMs: 60_000 },
      "Rate limit exceeded"
    );
    if (limited) {
      reportSuspicious("Chat token rate limit exceeded");
      return limited;
    }

    const reservation = await getAuthorizedChatReservation(reservationId, currentUser.id);
    if (!reservation) {
      reportSuspicious("Unauthorized chat token request");
      return createErrorResponse("Reservation not found or unauthorized", 404);
    }

    const capability = { [`chat:${reservationId}`]: ["subscribe" as const, "history" as const] };
    const response = await ablyTokenResponse({ clientId: currentUser.id, capability, ttlMs: TOKEN_TTL_MS });
    if (response.ok) {
      after(() => auditService.log({
        action: "CHAT_TOKEN_ISSUED",
        ipAddress,
        metadata: { capability: JSON.stringify(capability), route: ROUTE },
        resource: "ReservationChat",
        resourceId: reservationId,
        userAgent: getUserAgent(request.headers),
        userId: currentUser.id,
      }));
    }
    return response;
  } catch (error) {
    return handleRouteError(error, `POST ${ROUTE}`);
  }
}
