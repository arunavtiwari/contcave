import getCurrentUser from "@/app/actions/getCurrentUser";
import { createErrorResponse, handleRouteError } from "@/lib/api-utils";
import { damageProofDownload } from "@/lib/post-booking/damageProofDownload";
import prisma from "@/lib/prismadb";
import { can } from "@/lib/user/permissions";
import { objectIdSchema } from "@/schemas/common";

/** The studio's bill or quote behind a damage claim, for the studio owner and staff who review claims. */
export async function GET(_request: Request, props: { params: Promise<{ chargeId?: string }> }) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser?.id) return createErrorResponse("Authentication required", 401);
    const parsedId = objectIdSchema.safeParse((await props.params).chargeId);
    if (!parsedId.success) return createErrorResponse("Invalid claim ID", 400);
    const chargeId = parsedId.data;

    const charge = await prisma.additionalCharge.findUnique({
      where: { id: chargeId },
      select: { proofDocumentRef: true, reservation: { select: { bookingId: true, listing: { select: { userId: true } } } } },
    });
    const allowed = charge && (charge.reservation.listing.userId === currentUser.id || can(currentUser.role, "documents.view"));
    const download = allowed ? await damageProofDownload(charge.proofDocumentRef, charge.reservation.bookingId) : null;
    return download ?? createErrorResponse("Document not found", 404);
  } catch (error) {
    return handleRouteError(error, "GET damage claim proof");
  }
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
