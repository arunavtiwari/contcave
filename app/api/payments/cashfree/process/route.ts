import { Prisma } from "@prisma/client";
import crypto from "crypto";
import { NextRequest } from "next/server";

import getCurrentUser from "@/app/actions/getCurrentUser";
import { CANCELLATION_FEE_PERCENT } from "@/constants/cancellation";
import { GST_RATE } from "@/constants/gst";
import { createErrorResponse, createSuccessResponse, handleRouteError } from "@/lib/api-utils";
import { checkBookingSlot, parseTimeToMinutes } from "@/lib/availability";
import { studioBlocksBusinessInvoices } from "@/lib/booking/businessInvoices";
import { GUEST_ACCESS_PARAM, guestBookingToken } from "@/lib/booking/guestAccess";
import { type GuestBuyer, resolveGuestBuyer } from "@/lib/booking/guestCheckout";
import { BUSINESS_INVOICES_BLOCKED_MESSAGE, gstinStateCode, requiresRecipientAddress } from "@/lib/booking/invoiceRecipient";
import { cfCreateOrder } from "@/lib/cashfree/cashfree";
import { getClientIp } from "@/lib/http/requestMeta";
import { bookableAddons } from "@/lib/listing/equipment";
import { addGst, calculateSetPricing, validateSetSelection } from "@/lib/pricing";
import prisma from "@/lib/prismadb";
import { asEndOfDayMinutes } from "@/lib/scheduling";
import { formatRetryAfterMs, rateLimit } from "@/lib/security/rateLimit";
import { TransactionService } from "@/lib/transaction/service";
import { getValidatedBaseUrl } from "@/lib/utils";
import { GSTIN_STATE_MISMATCH } from "@/schemas/billing";
import { processPaymentSchema } from "@/schemas/cashfree";
import { AdditionalSetPricingType, ListingSet } from "@/types/set";


type ListingWithSets = Prisma.ListingGetPayload<{
    include: { sets: true; packages: true };
}>;

function stableStringify(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
    if (value && typeof value === "object") {
        return `{${Object.entries(value as Record<string, unknown>)
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
            .join(",")}}`;
    }
    return JSON.stringify(value);
}

function hashPaymentInput(input: Record<string, unknown>): string {
    return crypto.createHash("sha256").update(stableStringify(input)).digest("hex");
}

function normalizePhone(phone?: string | null) {
    if (!phone) return null;
    const digits = phone.replace(/\D/g, "");
    const stripped = digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : digits;
    return stripped.length === 10 ? stripped : null;
}

function sanitizeAddons(input: unknown): Array<{ qty: number; name?: string; id?: string }> {
    if (!input || typeof input !== 'object') return [];
    const arr = Array.isArray(input) ? input : Object.values(input);
    return arr
        .map((a: unknown) => {
            const item = a as { name?: string; id?: string; qty?: number };
            const quantity = Number(item?.qty ?? 0);
            return {
                name: typeof item?.name === "string" ? item.name.trim().slice(0, 100) : undefined,
                id: typeof item?.id === "string" ? item.id.trim().slice(0, 100) : undefined,
                qty: Number.isFinite(quantity) ? Math.floor(Math.max(0, Math.min(quantity, 100))) : 0,
            };
        })
        .filter((a) => a.qty > 0 && Boolean(a.id || a.name));
}

function buildBillingSnapshot(
    billing: { id: string; companyName: string; gstin: string; billingAddress: string } | null,
    customer: { customerStateCode: string; customerName?: string; customerAddress?: string },
) {
    return {
        ...customer,
        ...(billing
            ? { id: billing.id, companyName: billing.companyName, gstin: billing.gstin, billingAddress: billing.billingAddress }
            : {}),
    };
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
    try {
        if (!req.headers.get("content-type")?.includes("application/json")) {
            return createErrorResponse("Content-Type must be application/json", 415);
        }

        const rawBody = await req.text();
        if (new TextEncoder().encode(rawBody).byteLength > 100_000) {
            return createErrorResponse("Request body too large", 413);
        }

        let raw: unknown;
        try {
            raw = JSON.parse(rawBody);
        } catch {
            return createErrorResponse("Invalid JSON body", 400);
        }
        const parsed = processPaymentSchema.safeParse(raw);
        if (!parsed.success) {
            return createErrorResponse("Invalid request", 400, { issues: parsed.error.issues });
        }
        const data = parsed.data;

        const sessionUser = await getCurrentUser();
        const clientIp = getClientIp(req.headers);

        // Guest checkout: no session, so the details typed at checkout identify the buyer.
        let guest: GuestBuyer | null = null;
        if (!sessionUser?.id) {
            const guestName = data.customerName?.trim() || "";
            const guestEmail = data.customerEmail?.trim() || "";
            if (guestName.length < 2) return createErrorResponse("Please enter your name.", 400);
            if (!guestEmail) return createErrorResponse("Please enter your email address.", 400);
            if (!normalizePhone(data.customerPhone)) {
                return createErrorResponse("A valid 10-digit phone number is required (e.g., 9876543210).", 400);
            }

            const guestLimit = rateLimit({ key: `payment-order:guest:${clientIp}`, limit: 6, windowMs: 10 * 60_000 });
            if (!guestLimit.allowed) {
                const response = createErrorResponse("Too many payment attempts. Please wait and try again.", 429);
                response.headers.set("Retry-After", formatRetryAfterMs(guestLimit.resetAt));
                return response;
            }

            guest = await resolveGuestBuyer({
                name: guestName,
                email: guestEmail,
                phone: normalizePhone(data.customerPhone)!,
                billing: data.guestBilling ?? null,
            });
        }

        const currentUser = guest ?? {
            id: sessionUser!.id,
            name: sessionUser!.name ?? null,
            email: sessionUser!.email ?? null,
            phone: sessionUser!.phone ?? null,
        };

        const paymentLimit = rateLimit({
            key: `payment-order:${currentUser.id}:${clientIp}`,
            limit: 10,
            windowMs: 60_000,
        });
        if (!paymentLimit.allowed) {
            const response = createErrorResponse("Too many payment attempts. Please wait and try again.", 429);
            response.headers.set("Retry-After", formatRetryAfterMs(paymentLimit.resetAt));
            return response;
        }

        const customerPhone =
            normalizePhone(currentUser.phone) || normalizePhone(data.customerPhone) || null;
        if (!customerPhone) {
            return createErrorResponse("A valid 10-digit phone number is required (e.g., 9876543210).", 400);
        }


        const listing = await prisma.listing.findUnique({
            where: { id: data.listingId },
            include: {
                sets: true,
                packages: true,
            }
        });

        if (!listing) {
            return createErrorResponse("Listing not found", 404);
        }

        if (listing.userId === currentUser.id) {
            if (guest) return createErrorResponse("This email belongs to the studio owner. Owners can't book their own studio.", 400);
            return createErrorResponse("You cannot book your own listing", 403);
        }


        if (listing.status !== "VERIFIED" || !listing.active || listing.archivedAt) {
            return createErrorResponse("This listing is currently not accepting bookings", 400);
        }


        const selectedSetIds = Array.from(new Set((data.setIds || []).map((id) => id.trim()).filter(Boolean)));
        const selectedPackage = data.setPackageId
            ? (listing as ListingWithSets).packages.find((p) => p.id === data.setPackageId && p.isActive)
            : null;

        if (data.setPackageId && !selectedPackage) {
            return createErrorResponse("Selected package is no longer available", 400);
        }
        if (listing.hasSets) {
            if (selectedSetIds.length === 0) {
                return createErrorResponse("Select at least one set for this listing", 400);
            }

            const validSetIds = new Set(listing.sets.map((set) => set.id));
            const invalidSetIds = selectedSetIds.filter((id) => !validSetIds.has(id));
            if (invalidSetIds.length > 0) {
                return createErrorResponse("One or more selected sets are invalid for this listing", 400);
            }

            const selection = validateSetSelection(selectedSetIds, selectedPackage);
            if (!selection.valid) {
                return createErrorResponse(selection.error || "Invalid set selection", 400);
            }
        } else if (selectedSetIds.length > 0) {
            return createErrorResponse("Sets are not available for this listing", 400);
        }


        const slotError = await checkBookingSlot({
            listingId: data.listingId,
            date: data.startDate,
            startTime: data.startTime,
            endTime: data.endTime,
            setIds: selectedSetIds,
            packageDurationHours: selectedPackage?.durationHours ?? null,
            includeCalendar: true,
        });

        if (slotError) {
            return createErrorResponse(slotError, 400);
        }

        const startMin = parseTimeToMinutes(data.startTime);
        const endMin = asEndOfDayMinutes(parseTimeToMinutes(data.endTime));
        const durationMinutes = endMin - startMin;

        let bookingFee = 0;
        let pricingBreakdown: unknown = null;

        if (selectedPackage || (listing.hasSets && listing.sets.length > 0)) {
            const setPricingType = listing.additionalSetPricingType as AdditionalSetPricingType || null;

            const setsForCalc = listing.sets.map(s => ({
                id: s.id,
                name: s.name,
                price: s.price,
                position: s.position
            })) as ListingSet[];

            const result = calculateSetPricing({
                baseHourlyRate: listing.price ?? 0,
                durationMinutes,
                selectedSetIds,
                sets: setsForCalc,
                pricingType: setPricingType,
                selectedPackage: selectedPackage ? {
                    ...selectedPackage,
                    id: selectedPackage.id,
                    title: selectedPackage.title,
                    offeredPrice: selectedPackage.offeredPrice,
                    fixedAddOn: selectedPackage.fixedAddOn,
                    durationHours: selectedPackage.durationHours,
                    requiredSetCount: selectedPackage.requiredSetCount,
                    eligibleSetIds: selectedPackage.eligibleSetIds
                } : null,
            });
            bookingFee = result.subtotal;
            pricingBreakdown = result.breakdown;
        } else {
            const hours = Math.ceil(durationMinutes / 60);
            bookingFee = Number(listing.price) * hours;
        }

        const requestedAddons = sanitizeAddons(data.selectedAddons);
        let addonsSum = 0;

        // Paid equipment books as add-ons too; migrated items keep their original add-on id.
        const listingAddons = bookableAddons(
            Array.isArray(listing.addons)
                ? (listing.addons as Array<{ id?: string; name?: string; price?: number; qty?: number }>)
                : [],
            listing.equipment
        );
        const selectedAddons = new Map<string, {
            id?: string;
            name: string;
            price: number;
            qty: number;
            maxAvailable: number;
        }>();

        for (const requested of requestedAddons) {
            const listingAddon = listingAddons.find((addon) =>
                requested.id
                    ? Boolean(addon.id && addon.id === requested.id)
                    : Boolean(addon.name && requested.name && addon.name.toLowerCase() === requested.name.toLowerCase())
            );
            if (!listingAddon?.name) {
                return createErrorResponse("One or more selected add-ons are no longer available", 409);
            }

            const unitPrice = Number(listingAddon.price);
            if (!Number.isFinite(unitPrice) || unitPrice < 0) {
                return createErrorResponse(`Add-on "${listingAddon.name}" has an invalid price`, 409);
            }
            const maxAvailable = listingAddon.qty === undefined || listingAddon.qty === null
                ? Number.POSITIVE_INFINITY
                : Math.max(0, Math.floor(Number(listingAddon.qty) || 0));
            const key = listingAddon.id || listingAddon.name.toLowerCase();
            const previous = selectedAddons.get(key);
            selectedAddons.set(key, {
                id: listingAddon.id,
                name: listingAddon.name,
                price: unitPrice,
                qty: (previous?.qty || 0) + requested.qty,
                maxAvailable,
            });
        }

        const cleanedAddons = Array.from(selectedAddons.values());
        for (const item of cleanedAddons) {
            const requestedQty = item.qty;
            const maxAvailable = item.maxAvailable;
            if (maxAvailable === 0) {
                return createErrorResponse(`Add-on "${item.name}" is currently unavailable`, 409);
            }
            if (Number.isFinite(maxAvailable) && requestedQty > maxAvailable) {
                return createErrorResponse(
                    `Add-on "${item.name}" only has ${maxAvailable} available, but ${requestedQty} were requested`,
                    409
                );
            }
            addonsSum += item.price * requestedQty;
        }
        const persistedAddons = cleanedAddons.map(({ maxAvailable: _maxAvailable, ...addon }) => addon);

        if (data.pax && listing.maximumPax && data.pax > listing.maximumPax) {
            return createErrorResponse(`This studio allows up to ${listing.maximumPax} people`, 400);
        }
        const pax = data.pax ?? null;
        const shootType = data.shootType || null;

        const { gstAmount, total: amount } = addGst(bookingFee + addonsSum);

        if (Math.abs(Number(data.totalPrice) - amount) > 1) {
            return createErrorResponse("Booking price changed. Please refresh the page and try again.", 409);
        }

        if (amount <= 0) {
            return createErrorResponse("Calculated amount is zero. Invalid booking parameters.", 400);
        }

        if (amount > 10000000) {
            return createErrorResponse("Amount exceeds maximum limit", 400);
        }

        const billingDetailId = guest ? guest.billingDetailId : data.billingDetailId;
        const billingRecord = billingDetailId
            ? await prisma.billingDetails.findFirst({
                where: {
                    id: billingDetailId,
                    userId: currentUser.id,
                },
                select: {
                    id: true,
                    companyName: true,
                    gstin: true,
                    billingAddress: true,
                },
            })
            : null;

        if (billingDetailId && !billingRecord) {
            return createErrorResponse("Billing details were not found for this account", 400);
        }

        if (billingRecord) {
            if (await studioBlocksBusinessInvoices(listing.userId)) {
                return createErrorResponse(BUSINESS_INVOICES_BLOCKED_MESSAGE, 400);
            }
            if (gstinStateCode(billingRecord.gstin) !== data.customerStateCode) {
                return createErrorResponse(GSTIN_STATE_MISMATCH, 400);
            }
        }

        let recipient: { customerName: string; customerAddress: string } | null = null;
        if (requiresRecipientAddress(amount, Boolean(billingRecord))) {
            const customerName = (guest ? guest.name : data.customerName)?.trim() || "";
            if (customerName.length < 2) return createErrorResponse("Enter your full name for the invoice.", 400);
            if (!data.customerAddress) return createErrorResponse("Enter your full address for the invoice.", 400);
            recipient = { customerName, customerAddress: data.customerAddress };
        }

        const billingSnapshot = buildBillingSnapshot(billingRecord, {
            customerStateCode: data.customerStateCode,
            ...recipient,
        });

        const hash = hashPaymentInput({
            userId: currentUser.id,
            listingId: data.listingId,
            startDate: data.startDate,
            startTime: data.startTime,
            endTime: data.endTime,
            amount,
            billingDetailId: billingRecord?.id || null,
            billingSnapshot,
            setIds: selectedSetIds.sort(),
            setPackageId: data.setPackageId || null,
            pax,
            shootType,
            selectedAddons: persistedAddons.map((addon) => ({
                id: addon.id || null,
                name: addon.name,
                price: addon.price,
                qty: addon.qty,
            })),
        });
        const baseTId = "tid_" + hash.slice(0, 16);
        const paymentSessionCutoff = new Date(Date.now() - 20 * 60_000);

        const existingTxn = await TransactionService.findLatestByRef(baseTId, currentUser.id);

        if (
            existingTxn?.status === "PENDING"
            && existingTxn.createdAt >= paymentSessionCutoff
            && existingTxn.cfPaymentSessionId
        ) {
            const mode = (process.env.CASHFREE_ENV || "SANDBOX").toLowerCase() === "production" ? "production" : "sandbox";

            return createSuccessResponse({
                tId: existingTxn.cfTxnRef,
                paymentSessionId: existingTxn.cfPaymentSessionId,
                mode,
                reused: true,
                guestAccess: guest && existingTxn.cfTxnRef ? guestBookingToken(existingTxn.cfTxnRef) : undefined
            });
        }

        if (existingTxn?.status === "PENDING" && existingTxn.createdAt >= paymentSessionCutoff) {
            return createErrorResponse("Payment initialization is already in progress. Please wait a moment and try again.", 409);
        }
        if (existingTxn?.status === "SUCCESS" && !await TransactionService.isForCancelledBooking(existingTxn)) {
            return createErrorResponse("This booking payment has already been completed.", 409);
        }
        if (existingTxn?.status === "PENDING") {
            await TransactionService.updateStatus({ txnId: existingTxn.id, status: "EXPIRED" });
        }

        const tId = existingTxn
            ? `${baseTId}_${crypto.randomBytes(3).toString("hex")}`
            : baseTId;
        const transactionId = crypto.createHash("sha256").update(tId).digest("hex").slice(0, 24);

        const appUrl = getValidatedBaseUrl();

        let txn: Awaited<ReturnType<typeof TransactionService.create>>;
        try {
            txn = await TransactionService.create({
                id: transactionId,
                userId: currentUser.id,
                listingId: data.listingId,
                amount,
                currency: "INR",
                status: "PENDING",
                description: "Listing reservation",
                paymentMethod: "Cashfree",
                cfTxnRef: tId,
                metadata: {
                    startDate: data.startDate,
                    startTime: data.startTime,
                    endTime: data.endTime,
                    selectedAddons: persistedAddons,
                    billingDetailId: billingRecord?.id || null,
                    billingSnapshot,
                    setIds: selectedSetIds,
                    setPackageId: data.setPackageId || null,
                    pax,
                    shootType,
                    cancellationFeePercent: CANCELLATION_FEE_PERCENT,
                    ...(guest ? { guestCheckout: { accountCreated: guest.accountCreated } } : {}),
                    pricingSnapshot: pricingBreakdown || {
                        durationMinutes,
                        hourlyRate: Number(listing.price),
                        bookingFee,
                        addons: persistedAddons,
                        gstRate: GST_RATE,
                        gstAmount,
                        total: amount,
                    },
                },
            });
        } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
                const concurrentTxn = await TransactionService.findById(transactionId);
                if (concurrentTxn?.cfPaymentSessionId) {
                    const mode = (process.env.CASHFREE_ENV || "SANDBOX").toLowerCase() === "production" ? "production" : "sandbox";
                    return createSuccessResponse({
                        tId: concurrentTxn.cfTxnRef,
                        paymentSessionId: concurrentTxn.cfPaymentSessionId,
                        mode,
                        reused: true,
                        guestAccess: guest && concurrentTxn.cfTxnRef ? guestBookingToken(concurrentTxn.cfTxnRef) : undefined,
                    });
                }
                return createErrorResponse("Payment initialization is already in progress. Please wait a moment and try again.", 409);
            }
            throw error;
        }

        let order_id: string;
        let payment_session_id: string;

        try {
            if (process.env.E2E_ENABLE_CASHFREE_SIMULATOR === "true") {
                order_id = `e2e_order_${txn.id}`;
                payment_session_id = `e2e_session_${txn.id}`;
            } else {
                const customerName = (currentUser.name || data.customerName || "Customer").trim().slice(0, 100);
                const customerEmail = currentUser.email || data.customerEmail;

                if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
                    await TransactionService.fail(txn.id, "Payment initialization failed: invalid customer email").catch(() => { });
                    return createErrorResponse("Invalid email format", 400);
                }

                const orderResult = await cfCreateOrder({
                    transaction_id: tId,
                    order_amount: amount,
                    customer_id: txn.userId,
                    // Guests aren't signed in, so their return link carries a signed access token.
                    return_url: guest
                        ? `${appUrl}/api/payments/cashfree/return?tid={transaction_id}&${GUEST_ACCESS_PARAM}=${guestBookingToken(tId)}`
                        : `${appUrl}/api/payments/cashfree/return?tid={transaction_id}`,
                    notify_url: `${appUrl}/api/payments/cashfree/webhook`,
                    customer_name: customerName,
                    customer_email: customerEmail || undefined,
                    customer_phone: customerPhone,
                    expires_at: new Date(Date.now() + 20 * 60_000),
                });
                order_id = orderResult.order_id;
                payment_session_id = orderResult.payment_session_id;
            }
        } catch (orderError) {
            await TransactionService.fail(txn.id, `Payment initialization failed: ${orderError instanceof Error ? orderError.message : "Unknown error"}`).catch(() => { });
            throw orderError;
        }

        try {
            await TransactionService.updateSession(txn.id, payment_session_id, order_id);
        } catch (sessionError) {
            await TransactionService.fail(
                txn.id,
                `Payment initialization failed while saving the gateway session: ${sessionError instanceof Error ? sessionError.message : "Unknown error"}`
            ).catch(() => { });
            throw sessionError;
        }

        const mode = (process.env.CASHFREE_ENV || "SANDBOX").toLowerCase() === "production" ? "production" : "sandbox";

        return createSuccessResponse({
            tId,
            paymentSessionId: payment_session_id,
            mode,
            guestAccess: guest ? guestBookingToken(tId) : undefined,
        });
    } catch (err: unknown) {
        if (err && typeof err === 'object' && 'name' in err && err.name === "ZodError") {
            return createErrorResponse("Invalid request", 400, (err as { issues?: Record<string, unknown> }).issues);
        }
        return handleRouteError(err, "POST /api/payments/cashfree/process");
    }
}
