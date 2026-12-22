import { type DocumentProps, renderToBuffer } from "@react-pdf/renderer";
import React from "react";

import getCurrentUser from "@/app/actions/getCurrentUser";
import AgreementDocument from "@/components/pdfs/AgreementDocument";
import { createErrorResponse, createSuccessResponse, handleRouteError, readJsonObject } from "@/lib/api-utils";
import { isObjectId } from "@/lib/db/objectId";
import { getClientIp } from "@/lib/http/requestMeta";
import prisma from "@/lib/prismadb";
import { enforceRateLimit } from "@/lib/security/rateLimitResponse";
import { uploadPrivateDocument } from "@/lib/storage/privateDocuments";
import { normalizeSignatureDataUrl } from "@/lib/storage/signatureImage";
import { isOwner } from "@/lib/user/permissions";
import { formatISTDate } from "@/lib/utils";

export const runtime = "nodejs";

export async function POST(request: Request) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser?.id) return createErrorResponse("Unauthorized", 401);
        if (!isOwner(currentUser.role)) {
            return createErrorResponse("Only owners and administrators can generate listing agreements", 403);
        }

        const limited = enforceRateLimit(
            { key: `agreement-pdf:${currentUser.id}:${getClientIp(request.headers)}`, limit: 20, windowMs: 15 * 60_000 },
            "Too many agreement generation requests"
        );
        if (limited) return limited;

        const parsedBody = await readJsonObject(request, 1_500_000);
        if (!parsedBody.success) return parsedBody.response;
        const { listingId, signatureUrl, draft } = parsedBody.data;
        if (typeof listingId !== "string" || typeof signatureUrl !== "string") {
            return createErrorResponse("Missing listingId or signatureUrl", 400);
        }
        const signatureDataUrl = normalizeSignatureDataUrl(signatureUrl);

        const byId = isObjectId(listingId);
        const listing = await prisma.listing.findUnique({
            where: byId ? { id: listingId } : { slug: listingId },
            select: { id: true, userId: true, archivedAt: true },
        });
        const isUnsavedDraft = !listing && byId && draft === true;
        const isEditable = listing?.userId === currentUser.id && !listing.archivedAt;
        if (!isUnsavedDraft && !isEditable) return createErrorResponse("Listing not found", 404);

        const buffer = await renderToBuffer(
            React.createElement(AgreementDocument as React.ElementType, {
                signatureUrl: signatureDataUrl,
                dateStr: formatISTDate(new Date()),
            }) as React.ReactElement<DocumentProps>
        );

        const agreementId = `agreement-${Math.floor(Date.now() / 1000)}`;
        const key = `users/${currentUser.id}/listings/${listing?.id ?? listingId}/compliance/agreements/${agreementId}/signed.pdf`;
        const storageRef = await uploadPrivateDocument({ key, body: buffer, contentType: "application/pdf" });
        return createSuccessResponse({ storageRef, public_id: key });
    } catch (error) {
        return handleRouteError(error, "POST /api/agreements/generate");
    }
}
