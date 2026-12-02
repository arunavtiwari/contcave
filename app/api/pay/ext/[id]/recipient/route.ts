import { NextRequest } from "next/server";

import { createErrorResponse, createSuccessResponse, handleRouteError } from "@/lib/api-utils";
import { getClientIp } from "@/lib/http/requestMeta";
import { PostBookingService } from "@/lib/post-booking/service";
import { formatRetryAfterMs, rateLimit } from "@/lib/security/rateLimit";
import { objectIdSchema } from "@/schemas/common";
import { invoiceRecipientSchema } from "@/schemas/reservation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
};

export async function POST(req: NextRequest, props: Props) {
  try {
    const parsedId = objectIdSchema.safeParse((await props.params).id);
    const token = req.nextUrl.searchParams.get("token") || "";
    if (!parsedId.success || !/^[A-Za-z0-9_-]{32,100}$/.test(token)) {
      return createErrorResponse("Invalid payment link", 400);
    }
    const limit = rateLimit({
      key: `extension-recipient:${getClientIp(req.headers)}`,
      limit: 20,
      windowMs: 60_000,
    });
    if (!limit.allowed) {
      const response = createErrorResponse("Too many requests", 429);
      response.headers.set("Retry-After", formatRetryAfterMs(limit.resetAt));
      return response;
    }
    const parsed = invoiceRecipientSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return createErrorResponse(parsed.error.issues[0]?.message || "Enter your full name and address.", 400);
    const paymentSessionId = await PostBookingService.saveExtensionRecipient(parsedId.data, token, parsed.data);
    return createSuccessResponse({ ok: true, paymentSessionId });
  } catch (error) {
    return handleRouteError(error, "POST /api/pay/ext/[id]/recipient");
  }
}
