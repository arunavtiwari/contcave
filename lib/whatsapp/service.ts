import axios, { AxiosError } from "axios";

import { isExternalDeliveryDisabled } from "@/lib/notifications/external-delivery";

const WHATSAPP_API_URL = "https://graph.facebook.com/v21.0";
const DEFAULT_COUNTRY_CODE = process.env.WHATSAPP_DEFAULT_COUNTRY_CODE || "91";

const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 1_000;
const MAX_DELAY_MS = 10_000;
const MAX_JITTER_MS = 500;
const REQUEST_TIMEOUT_MS = 15_000;

const RETRYABLE_NETWORK_CODES = new Set(["ECONNABORTED", "ETIMEDOUT", "ECONNRESET", "ENOTFOUND"]);

const WHATSAPP_ERROR = {
    invalidParameter: 100,
    recipientNotOnWhatsApp: 131026,
    templateNotFound: 131030,
    templateParameterCount: 132000,
} as const;
const PERMANENT_WHATSAPP_ERRORS = new Set<number | undefined>(Object.values(WHATSAPP_ERROR));

type SendTemplateInput = {
    to: string;
    templateName: string;
    languageCode?: string;
    bodyValues: string[];
    idempotencyKey?: string;
};

type WhatsAppApiError = { error?: { message?: string; code?: number } };

type WhatsAppSendResult = {
    success: boolean;
    messageId: string | null;
    raw: unknown;
};

type ParsedApiError = {
    status?: number;
    code?: string;
    message: string;
    retryable: boolean;
    retryAfterMs?: number;
};

type TemplateParams<Field extends string> = Record<Field, string> & { idempotencyKey?: string };

function getCredentials(): { phoneNumberId: string; accessToken: string } {
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
    if (!phoneNumberId || !accessToken) {
        throw new Error("WhatsApp credentials missing: WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN must be set.");
    }
    return { phoneNumberId, accessToken };
}

function parseRetryAfterMs(header: unknown): number | undefined {
    const seconds = Number.parseInt(String(header ?? ""), 10);
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1_000 : undefined;
}

function parseApiError(error: unknown): ParsedApiError {
    if (!(error instanceof AxiosError)) {
        return { message: error instanceof Error ? error.message : String(error), retryable: false };
    }

    const status = error.response?.status;
    const apiError = (error.response?.data as WhatsAppApiError | undefined)?.error;
    const isTransient = status === 429
        || (status !== undefined && status >= 500 && status < 600)
        || RETRYABLE_NETWORK_CODES.has(error.code ?? "");

    return {
        status,
        code: error.code,
        message: apiError?.message ? `[${apiError.code ?? status}] ${apiError.message}` : error.message,
        retryable: isTransient && !PERMANENT_WHATSAPP_ERRORS.has(apiError?.code),
        retryAfterMs: parseRetryAfterMs(error.response?.headers?.["retry-after"]),
    };
}

export function calculateRetryDelay(attempt: number, retryAfterMs = 0): number {
    const exponentialMs = BASE_DELAY_MS * 2 ** (attempt - 1);
    return Math.min(Math.max(retryAfterMs, exponentialMs), MAX_DELAY_MS) + Math.random() * MAX_JITTER_MS;
}

function formatPhoneNumber(phone: string): string | null {
    const digits = (phone || "").replace(/\D/g, "");
    if (digits.length === 10) return `${DEFAULT_COUNTRY_CODE}${digits}`;
    return digits.length > 10 && digits.length <= 15 ? digits : null;
}

const maskPhone = (phone: string) => `***${phone.slice(-4)}`;

async function sendMessage({
    to,
    templateName,
    languageCode = "en",
    bodyValues,
    idempotencyKey,
}: SendTemplateInput): Promise<WhatsAppSendResult> {
    if (isExternalDeliveryDisabled("whatsapp")) {
        return { success: true, messageId: null, raw: { skipped: true } };
    }

    const { phoneNumberId, accessToken } = getCredentials();
    const recipient = formatPhoneNumber(to);
    if (!recipient) throw new Error("Invalid phone number for WhatsApp");

    const payload = {
        messaging_product: "whatsapp",
        to: recipient,
        type: "template",
        template: {
            name: templateName,
            language: { code: languageCode },
            components: [{ type: "body", parameters: bodyValues.map((text) => ({ type: "text", text })) }],
        },
    };
    const headers = {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    };
    const logContext = { to: maskPhone(recipient), templateName };

    for (let attempt = 1; ; attempt += 1) {
        try {
            const { data } = await axios.post(`${WHATSAPP_API_URL}/${phoneNumberId}/messages`, payload, {
                headers,
                timeout: REQUEST_TIMEOUT_MS,
            });
            const messageId: string | null = data?.messages?.[0]?.id ?? null;
            console.warn("[WhatsApp] Message sent", { ...logContext, messageId, attempt });
            return { success: true, messageId, raw: data };
        } catch (error) {
            const { status, code, message, retryable, retryAfterMs } = parseApiError(error);
            if (!retryable || attempt === MAX_ATTEMPTS) {
                console.error("[WhatsApp] Message failed", { ...logContext, attempt, status, code, error: message });
                throw new Error(`WhatsApp API error: ${message}`);
            }

            const delayMs = calculateRetryDelay(attempt, retryAfterMs);
            console.warn("[WhatsApp] Retrying", { ...logContext, attempt, delayMs: Math.round(delayMs), status, error: message });
            await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
    }
}

function templateSender<Field extends string>(templateName: string, bodyFields: readonly Field[]) {
    return (to: string, params: TemplateParams<Field>): Promise<WhatsAppSendResult> =>
        sendMessage({
            to,
            templateName,
            bodyValues: bodyFields.map((field) => params[field]),
            idempotencyKey: params.idempotencyKey,
        });
}

const sendBookingRejected = templateSender("booking_rejected_customer", ["customerName", "listingTitle", "rejectReason"]);

export const WhatsappService = {
    sendBookingReceivedHost: templateSender("booking_received_host", [
        "hostName", "customerName", "listingTitle", "startDate", "startTime",
    ]),
    sendBookingConfirmedCustomer: templateSender("booking_confirmed_customer", [
        "customerName", "listingTitle", "startDate", "startTime", "locationLink",
    ]),
    sendBookingReminderCustomer: templateSender("booking_reminder_customer", [
        "customerName", "listingTitle", "startTime",
    ]),
    sendPaymentTransferredHost: templateSender("payment_transferred_host", [
        "hostName", "amount", "listingTitle", "date",
    ]),
    sendBookingReceivedCustomer: templateSender("booking_received_customer", [
        "customerName", "listingTitle", "startDate", "startTime",
    ]),
    sendBookingCancelledHost: templateSender("booking_cancelled_host", [
        "hostName", "customerName", "listingTitle", "startDate",
    ]),
    sendBookingRejectedCustomer: (
        to: string,
        params: { customerName: string; listingTitle: string; rejectReason?: string; idempotencyKey?: string }
    ) => sendBookingRejected(to, { ...params, rejectReason: params.rejectReason || "Not provided" }),
    sendExtensionNudgeHost: templateSender("extension_nudge_host", [
        "hostName", "customerName", "endTime", "bookingUrl",
    ]),
    sendExtensionPaymentCustomer: templateSender("extension_payment_customer", [
        "customerName", "listingTitle", "duration", "amount", "paymentUrl",
    ]),
    sendAdditionalChargePaymentCustomer: templateSender("additional_charge_payment_customer", [
        "customerName", "listingTitle", "chargeType", "amount", "paymentUrl",
    ]),
};
