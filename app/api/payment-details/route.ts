import { NextRequest } from 'next/server';
import { z } from 'zod';

import getCurrentUser from '@/app/actions/getCurrentUser';
import { createErrorResponse, createSuccessResponse, handleRouteError } from '@/lib/api-utils';
import { UserFacingError } from '@/lib/errors';
import { savePaymentDetails } from '@/lib/payout/savePaymentDetails';
import { isOwner } from '@/lib/user/permissions';

export async function POST(request: NextRequest) {
    try {
        const currentUser = await getCurrentUser();
        if (!currentUser?.id) {
            return createErrorResponse("Unauthorized", 401);
        }
        if (!isOwner(currentUser.role)) {
            return createErrorResponse("Only owners can manage payment details", 403);
        }

        const contentType = request.headers.get('content-type') || '';
        if (!contentType.includes('multipart/form-data')) {
            return createErrorResponse('Expected multipart/form-data', 415);
        }
        const contentLength = Number(request.headers.get('content-length') || 0);
        if (Number.isFinite(contentLength) && contentLength > 50_000) {
            return createErrorResponse('Request body too large', 413);
        }

        const form = await request.formData();
        if (Array.from(form.keys()).length > 20 || Array.from(form.values()).some(value => typeof value !== 'string')) {
            return createErrorResponse('Invalid payment details form', 400);
        }

        const rawData: Record<string, string> = {};
        form.forEach((val, key) => {
            if (typeof val === 'string') rawData[key] = val.trim();
        });

        if (rawData.userId && rawData.userId !== currentUser.id) {
            return createErrorResponse("You can only update your own payment details", 403);
        }
        delete rawData.userId;

        const saved = await savePaymentDetails(currentUser, rawData);
        return createSuccessResponse(saved.data, 200, saved.message);
    } catch (error) {
        if (error instanceof z.ZodError) {
            const msg = error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ');
            return createErrorResponse(`Validation failed: ${msg}`, 400);
        }
        if (error instanceof UserFacingError) {
            return createErrorResponse(error.message, error.status);
        }
        return handleRouteError(error, "POST /api/payment-details");
    }
}
