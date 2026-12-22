import getCurrentUser from "@/app/actions/getCurrentUser";
import { createErrorResponse, createSuccessResponse, handleRouteError } from "@/lib/api-utils";
import { getClientIp } from "@/lib/http/requestMeta";
import { enforceRateLimit } from "@/lib/security/rateLimitResponse";
import { isOwner } from "@/lib/user/permissions";
import { VerificationService } from "@/lib/verification/service";

export const runtime = "nodejs";

const AADHAAR_MULTIPART_MAX_BYTES = 6 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser?.id) return createErrorResponse("Unauthorized", 401);
    if (!isOwner(currentUser.role)) {
      return createErrorResponse("Only owners and administrators can complete Aadhaar verification", 403);
    }
    if (currentUser.aadhaar_verified) {
      return createSuccessResponse({ user: currentUser, alreadyVerified: true });
    }
    if (!request.headers.get("content-type")?.includes("multipart/form-data")) {
      return createErrorResponse("Expected multipart/form-data", 415);
    }
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (Number.isFinite(contentLength) && contentLength > AADHAAR_MULTIPART_MAX_BYTES) {
      return createErrorResponse("Aadhaar document is too large. Upload a file up to 5 MB", 413);
    }

    const limited = enforceRateLimit(
      { key: `aadhaar-verify:${currentUser.id}:${getClientIp(request.headers)}`, limit: 5, windowMs: 15 * 60_000 },
      "Too many verification attempts. Please wait and try again."
    );
    if (limited) return limited;

    const formData = await request.formData();
    const file = formData.get("aadhaarDocument");
    if (!(file instanceof File)) return createErrorResponse("Aadhaar document is required", 400);

    return createSuccessResponse(await VerificationService.verifyAadhaarOcr(currentUser.id, file));
  } catch (error) {
    return handleRouteError(error, "POST /api/user/verify/aadhaar");
  }
}
