import { type NextRequest } from "next/server";

import { createErrorResponse, handleRouteError } from "@/lib/api-utils";
import { damageProofDownload } from "@/lib/post-booking/damageProofDownload";
import { PostBookingService } from "@/lib/post-booking/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The bill or quote behind a damage claim, for the customer holding its payment link. */
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await props.params;
    const charge = await PostBookingService.getChargePayment(id, req.nextUrl.searchParams.get("token") || "");
    const download = charge ? await damageProofDownload(charge.proofDocumentRef, charge.reservation.bookingId) : null;
    return download ?? createErrorResponse("Document not found", 404);
  } catch (error) {
    return handleRouteError(error, "GET /api/pay/charge/[id]/proof");
  }
}
