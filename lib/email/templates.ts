import { formatINR, getValidatedBaseUrl } from "@/lib/utils";

import { escapeEmailHtml } from "./html";
import { AttachmentInput, sendEmail } from "./mailer";

const formatInr = formatINR;

export type GuestEmailAccess = {
    bookingUrl: string;
    setPasswordUrl?: string | null;
};

function guestAccessBlock(access: GuestEmailAccess) {
    const button = (label: string, url: string, primary: boolean) =>
        `<a href="${escapeEmailHtml(url)}" style="${primary ? "background:#111827;color:#ffffff;" : "background:#ffffff;color:#111827;border:1px solid #d1d5db;"}padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:600;display:inline-block;margin:4px 8px 4px 0;">${escapeEmailHtml(label)}</a>`;
    return `
                  <div style="margin:28px 0 0;padding:16px;border:1px solid #e5e7eb;border-radius:8px;background:#f9fafb;">
                    <p style="margin:0 0 8px;font-weight:600;color:#111827;">You booked as a guest</p>
                    <p style="margin:0 0 12px;font-size:14px;">${escapeEmailHtml(
                        access.setPasswordUrl
                            ? "Keep this email to check your booking. Set a password to manage bookings and chat with the studio from your ContCave account. The set-password link works for 7 days."
                            : "Keep this email to check your booking. This email already has a ContCave account: log in to see the booking in your dashboard."
                    )}</p>
                    ${button("View your booking", access.bookingUrl, true)}
                    ${access.setPasswordUrl ? button("Set a password", access.setPasswordUrl, false) : ""}
                  </div>`;
}

function buildReservationEmailHtml(input: {
    greetingName: string;
    intro: string;
    studioName: string;
    startDate: string;
    startTime: string;
    endTime: string;
    totalPrice: number;
    amountLabel?: string;
    amountLines?: Array<{ label: string; amount: number }>;
    detailsHeading?: string;
    addons?: string | null;
    studioLocation?: string;
    nextSteps?: string[];
    cta?: { label: string; url: string };
    guestAccess?: GuestEmailAccess;
}) {
    const hasAddons = Boolean(input.addons?.trim());
    const detailRows = [
        ["Date", input.startDate],
        ...(input.startTime || input.endTime
            ? [["Time", `${input.startTime} - ${input.endTime}`]]
            : []),
        ...(input.amountLines ?? []).map(({ label, amount }) => [label, amount < 0 ? `− ${formatInr(-amount)}` : formatInr(amount)]),
        [input.amountLabel || "Total", formatInr(input.totalPrice)],
        ...(hasAddons ? [["Add-ons", input.addons!]] : []),
        ...(input.studioLocation ? [["Location", input.studioLocation]] : []),
    ];

    return `
  <!DOCTYPE html>
  <html>
  <head><meta charset="UTF-8" /><title>ContCave Booking Update</title></head>
  <body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#374151;">
    <table width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table width="100%" style="max-width:560px;background:#ffffff;border-radius:8px;padding:32px;">
            <tr>
              <td style="font-size:15px;line-height:1.6;">
                <div style="margin-bottom:24px;text-align:left;">
                  <img src="${getValidatedBaseUrl()}/assets/logo.png" alt="ContCave" style="height:36px;width:auto;display:block;" />
                </div>
                <p>Hi ${escapeEmailHtml(input.greetingName)},</p>
                <p>${escapeEmailHtml(input.intro)}</p>
                <h2 style="font-size:18px;color:#111827;margin:24px 0 12px;">${escapeEmailHtml(input.detailsHeading || "Booking Details")}</h2>
                <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
                  ${detailRows
                      .map(
                          ([label, value]) => `
                    <tr>
                      <td style="padding:8px 0;color:#6b7280;width:120px;">${escapeEmailHtml(label)}</td>
                      <td style="padding:8px 0;color:#111827;font-weight:600;">${escapeEmailHtml(value)}</td>
                    </tr>
                  `,
                      )
                      .join("")}
                </table>
                ${
                    input.nextSteps?.length
                        ? `
                  <h2 style="font-size:18px;color:#111827;margin:24px 0 12px;">Next Steps</h2>
                  <ul style="padding-left:20px;margin:0;">
                    ${input.nextSteps.map((step) => `<li>${escapeEmailHtml(step)}</li>`).join("")}
                  </ul>
                `
                        : ""
                }
                ${
                    input.cta
                        ? `
                  <p style="text-align:center;margin:28px 0 0;">
                    <a href="${escapeEmailHtml(input.cta.url)}" style="background:#111827;color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600;display:inline-block;">${escapeEmailHtml(input.cta.label)}</a>
                  </p>
                `
                        : ""
                }
                ${input.guestAccess ? guestAccessBlock(input.guestAccess) : ""}
                <hr style="border:none;border-top:1px solid #e5e7eb;margin:32px 0;" />
                <p style="font-size:13px;color:#9ca3af;line-height:1.6;margin:0;">ContCave by Arkanet Ventures LLP.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>
  `;
}

export function getEmailVerificationCodeTemplate(
    name: string,
    code: string,
): string {
    return `
  <!DOCTYPE html>
  <html>
  <head><meta charset="UTF-8" /><title>Verify your ContCave email</title></head>
  <body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#374151;">
    <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px;">
      <table width="100%" style="max-width:480px;background:#ffffff;border-radius:8px;padding:32px;"><tr><td style="font-size:15px;line-height:1.6;">
        <div style="margin-bottom:24px;"><img src="${getValidatedBaseUrl()}/assets/logo.png" alt="ContCave" style="height:36px;width:auto;display:block;" /></div>
        <p>Hi ${escapeEmailHtml(name || "there")},</p>
        <p>Enter this code in ContCave to confirm that this email address belongs to you:</p>
        <p style="margin:28px 0;text-align:center;font-size:30px;letter-spacing:8px;font-weight:700;color:#111827;">${escapeEmailHtml(code)}</p>
        <p style="font-size:14px;color:#6b7280;">This code expires in 10 minutes. If you did not request it, you can safely ignore this email.</p>
        <hr style="border:none;border-top:1px solid #e5e7eb;margin:32px 0;" />
        <p style="font-size:13px;color:#9ca3af;margin:0;">ContCave by Arkanet Ventures LLP.</p>
      </td></tr></table>
    </td></tr></table>
  </body>
  </html>`;
}

export type PasswordLinkPurpose = "reset" | "invite";

export const PASSWORD_LINK_COPY = {
    reset: {
        subject: "Reset your password",
        intro: "We received a request to reset your password. Click the button below to choose a new one:",
        button: "Reset Password",
        footer: "If you didn't request this, you can safely ignore this email.",
    },
    invite: {
        subject: "Set up your ContCave staff account",
        intro: "You've been given access to the ContCave admin panel. Click the button below to choose your password:",
        button: "Set Password",
        footer: "If you weren't expecting this, you can safely ignore this email.",
    },
} as const satisfies Record<PasswordLinkPurpose, Record<string, string>>;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;

export function linkLifetimeText(ttlMs: number): string {
    return ttlMs >= DAY_MS && ttlMs % DAY_MS === 0
        ? plural(ttlMs / DAY_MS, "day")
        : plural(Math.max(1, Math.round(ttlMs / HOUR_MS)), "hour");
}

export function getPasswordLinkTemplate({
    name,
    linkUrl,
    purpose,
    ttlMs,
    staffSignInUrl,
}: {
    name: string;
    linkUrl: string;
    purpose: PasswordLinkPurpose;
    ttlMs: number;
    staffSignInUrl?: string;
}): string {
    const copy = PASSWORD_LINK_COPY[purpose];
    return `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="UTF-8" />
    <title>${copy.subject}</title>
  </head>
  <body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;">
    <table width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td align="center" style="padding:40px 0;">
          <table width="100%" style="max-width:480px;background:#ffffff;border-radius:8px;padding:32px;">
            <tr>
              <td style="color:#374151;font-size:15px;line-height:1.6;">
                <div style="margin-bottom:24px;text-align:left;">
                  <img src="${getValidatedBaseUrl()}/assets/logo.png" alt="ContCave" style="height:36px;width:auto;display:block;" />
                </div>
                <p>Hi ${escapeEmailHtml(name || "there")},</p>
                <p>${copy.intro}</p>
                <p style="font-size:14px;color:#6b7280;">This link expires in ${linkLifetimeText(ttlMs)}.</p>
                <div style="text-align:center;margin:32px 0;">
                    <a href="${escapeEmailHtml(linkUrl)}" 
                     style="background:#000000;color:#ffffff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600;display:inline-block;">
                    ${copy.button}
                  </a>
                </div>
                ${staffSignInUrl ? `<p>Then sign in to the admin panel at <a href="${escapeEmailHtml(staffSignInUrl)}" style="color:#000000;">${escapeEmailHtml(staffSignInUrl)}</a>.</p>` : ""}
                <p style="font-size:14px;color:#6b7280;">${copy.footer}</p>
                <hr style="border:none;border-top:1px solid #e5e7eb;margin:32px 0;" />
                <p style="font-size:13px;color:#9ca3af;margin:0;">ContCave by Arkanet Ventures LLP.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>
  `;
}

export function getHostOnboardingTemplate(name: string): string {
    const ctaUrl = `${getValidatedBaseUrl()}/dashboard/properties`;
    return `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="UTF-8" />
    <title>Welcome to ContCave - Host</title>
    <style>
      .preheader { display: none !important; visibility: hidden; opacity: 0; height: 0; width: 0; overflow: hidden; }
    </style>
  </head>
  <body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;">
    <span class="preheader">Welcome to India's creator ecosystem!</span>
    <table width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td align="center" style="padding:40px 0;">
          <table width="100%" style="max-width:480px;background:#ffffff;border-radius:8px;padding:32px;">
            <tr>
              <td style="color:#374151;font-size:15px;line-height:1.6;">
                <div style="margin-bottom:24px;text-align:left;">
                  <img src="${getValidatedBaseUrl()}/assets/logo.png" alt="ContCave" style="height:36px;width:auto;display:block;" />
                </div>
                <p>Hi ${escapeEmailHtml(name)},</p>
                <p>Welcome to <strong>ContCave</strong>! We're thrilled to have you join our ecosystem as a host.</p>
                <p>As a host, you can list your studio, manage bookings, and connect with top-tier creators across the country.</p>
                <div style="text-align:center;margin:32px 0;">
                  <a href="${ctaUrl}"
                     style="background:#000000;color:#ffffff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600;display:inline-block;">
                    Manage your Properties
                  </a>
                </div>
                <p style="font-size:14px;color:#6b7280;">If you have any questions or need help getting started, simply reply to this email.</p>
                <hr style="border:none;border-top:1px solid #e5e7eb;margin:32px 0;" />
                <p style="font-size:13px;color:#9ca3af;line-height:1.6;margin:0;">
                  Building an ecosystem for India's growing creator economy.<br /><br />
                  ContCave by Arkanet Ventures LLP.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>
  `;
}

export function getCustomerOnboardingTemplate(name: string): string {
    const ctaUrl = `${getValidatedBaseUrl()}/studios`;
    return `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="UTF-8" />
    <title>Welcome to ContCave</title>
    <style>
      .preheader { display: none !important; visibility: hidden; opacity: 0; height: 0; width: 0; overflow: hidden; }
    </style>
  </head>
  <body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;">
    <span class="preheader">Welcome to India's creator ecosystem!</span>
    <table width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td align="center" style="padding:40px 0;">
          <table width="100%" style="max-width:480px;background:#ffffff;border-radius:8px;padding:32px;">
            <tr>
              <td style="color:#374151;font-size:15px;line-height:1.6;">
                <div style="margin-bottom:24px;text-align:left;">
                  <img src="${getValidatedBaseUrl()}/assets/logo.png" alt="ContCave" style="height:36px;width:auto;display:block;" />
                </div>
                <p>Hi ${escapeEmailHtml(name)},</p>
                <p>Welcome to <strong>ContCave</strong>! We're thrilled to have you join our ecosystem for India's growing creator economy.</p>
                <p>Discover the perfect spaces for your creative projects, manage your bookings, and find your next inspiration.</p>
                <div style="text-align:center;margin:32px 0;">
                  <a href="${ctaUrl}"
                     style="background:#000000;color:#ffffff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600;display:inline-block;">
                    Start Exploring Spaces
                  </a>
                </div>
                <p style="font-size:14px;color:#6b7280;">If you have any questions or need help getting started, simply reply to this email.</p>
                <hr style="border:none;border-top:1px solid #e5e7eb;margin:32px 0;" />
                <p style="font-size:13px;color:#9ca3af;line-height:1.6;margin:0;">
                  Building an ecosystem for India's growing creator economy.<br /><br />
                  ContCave by Arkanet Ventures LLP.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>
  `;
}

const BOOKING_END_INVOICE_NOTE = "Your tax invoice will be emailed when your booking ends.";

export async function sendReservationConfirmationCustomer(input: {
    toEmail: string;
    toName?: string;
    studioName: string;
    startDate: string;
    startTime: string;
    endTime: string;
    totalPrice: number;
    addons?: string | null;
    studioLocation: string;
    additionalInfo?: string;
    setNames?: string;
    packageTitle?: string | null;
    templateId?: string;
    bookingId?: string;
    attachments?: AttachmentInput[];
    guestAccess?: GuestEmailAccess;
}) {
    const receiptLine = input.attachments?.length ? " Your payment receipt is attached." : "";
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `Your ContCave booking is confirmed: ${input.studioName}`,
        html: buildReservationEmailHtml({
            greetingName: input.toName || "there",
            intro: `Your booking for ${input.studioName} has been confirmed.${receiptLine} ${BOOKING_END_INVOICE_NOTE}`,
            studioName: input.studioName,
            startDate: input.startDate,
            startTime: input.startTime,
            endTime: input.endTime,
            totalPrice: input.totalPrice,
            addons: input.addons,
            studioLocation: input.studioLocation,
            nextSteps: [
                "Review the studio's guidelines for parking, access, and equipment use.",
                "Arrive at least 15 minutes before your booking time.",
            ],
            guestAccess: input.guestAccess,
        }),
        attachments: input.attachments,
    });
}

export async function sendCustomerPaymentInvoice(input: {
    toEmail: string;
    toName?: string;
    studioName: string;
    bookingId: string;
    paymentLabel: string;
    startDate: string;
    startTime: string;
    endTime: string;
    amount: number;
    studioLocation?: string;
    attachments: AttachmentInput[];
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `Your ContCave tax invoice: ${input.paymentLabel}`,
        html: buildReservationEmailHtml({
            greetingName: input.toName || "there",
            intro: `Your tax invoice for ${input.paymentLabel} at ${input.studioName} is attached for your records.`,
            studioName: input.studioName,
            startDate: input.startDate,
            startTime: input.startTime,
            endTime: input.endTime,
            totalPrice: input.amount,
            amountLabel: "Amount paid",
            detailsHeading: "Payment Details",
            studioLocation: input.studioLocation,
            nextSteps: [
                "Keep this tax invoice for your records.",
                "Contact ContCave support if you need help with this payment.",
            ],
        }),
        attachments: input.attachments,
    });
}

export async function sendReservationReceivedCustomer(input: {
    toEmail: string;
    toName?: string;
    studioName: string;
    startDate: string;
    startTime: string;
    endTime: string;
    totalPrice: number;
    addons?: string | null;
    studioLocation: string;
    bookingId?: string;
    attachments: AttachmentInput[];
    guestAccess?: GuestEmailAccess;
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `We received your ContCave booking request: ${input.studioName}`,
        html: buildReservationEmailHtml({
            greetingName: input.toName || "there",
            intro: `We have received your booking request for ${input.studioName}. Your payment receipt is attached for your records. The studio owner has been notified and will review it shortly. We will email you once a decision has been made. ${BOOKING_END_INVOICE_NOTE}`,
            studioName: input.studioName,
            startDate: input.startDate,
            startTime: input.startTime,
            endTime: input.endTime,
            totalPrice: input.totalPrice,
            addons: input.addons,
            studioLocation: input.studioLocation,
            nextSteps: [
                "We will notify you as soon as the studio owner approves your booking.",
                input.guestAccess
                    ? "You can track this request with the View your booking link below."
                    : "You can track this request from your bookings dashboard.",
            ],
            guestAccess: input.guestAccess,
        }),
        attachments: input.attachments,
    });
}

export async function sendReviewReminderCustomer(input: {
    toEmail: string;
    toName?: string;
    studioName: string;
    startDate: string;
    startTime: string;
    endTime: string;
    totalPrice: number;
    studioLocation?: string;
    reviewUrl: string;
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `How was ${input.studioName}?`,
        html: buildReservationEmailHtml({
            greetingName: input.toName || "there",
            intro: `Your session at ${input.studioName} has been completed. Share a short review to help other creators choose the right space.`,
            studioName: input.studioName,
            startDate: input.startDate,
            startTime: input.startTime,
            endTime: input.endTime,
            totalPrice: input.totalPrice,
            studioLocation: input.studioLocation,
            detailsHeading: "Completed Booking",
            cta: { label: "Leave a review", url: input.reviewUrl },
        }),
    });
}

export async function sendReservationConfirmationOwner(input: {
    toEmail: string;
    toName?: string;
    studioName: string;
    startDate: string;
    startTime: string;
    endTime: string;
    totalPrice: number;
    customerName: string;
    setNames?: string;
    packageTitle?: string | null;
    templateId?: string;
    bookingId?: string;
    addons?: string | null;
    formattedStartDate?: string;
    formattedStartTime?: string;
    formattedEndTime?: string;
    attachments?: AttachmentInput[];
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `New ContCave booking: ${input.studioName}`,
        html: buildReservationEmailHtml({
            greetingName: input.toName || "there",
            intro: `${input.customerName || "A customer"} booked ${input.studioName}.`,
            studioName: input.studioName,
            startDate: input.formattedStartDate || input.startDate,
            startTime: input.formattedStartTime || input.startTime,
            endTime: input.formattedEndTime || input.endTime,
            totalPrice: input.totalPrice,
            addons: input.addons,
            nextSteps: [
                "Review the booking in your dashboard and prepare the studio for the scheduled slot.",
            ],
        }),
        attachments: input.attachments,
    });
}

export async function sendReservationRejectedCustomer(input: {
    toEmail: string;
    toName?: string;
    studioName: string;
    startDate: string;
    startTime: string;
    endTime: string;
    totalPrice: number;
    rejectReason?: string | null;
    attachments: AttachmentInput[];
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `Your ContCave booking was not approved: ${input.studioName}`,
        html: buildReservationEmailHtml({
            greetingName: input.toName || "there",
            intro: `The studio was unable to approve your booking request for ${input.studioName}. A refund has been initiated to your original payment method, and ${refundDocumentNote(input.attachments)}.`,
            studioName: input.studioName,
            startDate: input.startDate,
            startTime: input.startTime,
            endTime: input.endTime,
            totalPrice: input.totalPrice,
            nextSteps: [
                input.rejectReason
                    ? `Reason provided: ${input.rejectReason}`
                    : "Reason provided: Not specified.",
                "Contact ContCave support if you need help with refund eligibility or status.",
            ],
        }),
        attachments: input.attachments,
    });
}

export async function sendReservationCancelledOwner(input: {
    toEmail: string;
    toName?: string;
    customerName: string;
    studioName: string;
    startDate: string;
    startTime: string;
    endTime: string;
    totalPrice: number;
    attachments?: AttachmentInput[];
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `Booking request cancelled: ${input.studioName}`,
        html: buildReservationEmailHtml({
            greetingName: input.toName || "there",
            intro: `${input.customerName || "The customer"} cancelled their pending booking request for ${input.studioName}. The slot has been released and the customer gets a full refund.`,
            studioName: input.studioName,
            startDate: input.startDate,
            startTime: input.startTime,
            endTime: input.endTime,
            totalPrice: input.totalPrice,
            nextSteps: ["No action is required from your side."],
        }),
        attachments: input.attachments,
    });
}

export async function sendReservationPendingOwner(input: {
    toEmail: string;
    toName?: string;
    studioName: string;
    startDate: string;
    startTime: string;
    endTime: string;
    totalPrice: number;
    customerName: string;
    bookingId?: string;
    addons?: string | null;
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `New ContCave booking request: ${input.studioName}`,
        html: buildReservationEmailHtml({
            greetingName: input.toName || "there",
            intro: `${input.customerName || "A customer"} has paid for a booking request at ${input.studioName}. Please approve or reject it from your dashboard.`,
            studioName: input.studioName,
            startDate: input.startDate,
            startTime: input.startTime,
            endTime: input.endTime,
            totalPrice: input.totalPrice,
            addons: input.addons,
            nextSteps: [
                "Review the pending request in your reservations dashboard.",
            ],
        }),
    });
}

export async function sendReservationRefundCustomer(input: {
    toEmail: string;
    toName?: string;
    studioName: string;
    startDate: string;
    startTime: string;
    endTime: string;
    totalPrice: number;
    reason?: string | null;
    attachments: AttachmentInput[];
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `Refund initiated for your ContCave booking request: ${input.studioName}`,
        html: buildReservationEmailHtml({
            greetingName: input.toName || "there",
            intro: `Your pending booking request for ${input.studioName} has been cancelled. A refund has been initiated to your original payment method, and ${refundDocumentNote(input.attachments)}.`,
            studioName: input.studioName,
            startDate: input.startDate,
            startTime: input.startTime,
            endTime: input.endTime,
            totalPrice: input.totalPrice,
            nextSteps: [
                input.reason
                    ? `Reason: ${input.reason}`
                    : "Reason: Booking request cancelled before host approval.",
                "Refunds usually reflect within 5-7 business days, depending on your bank or payment provider.",
            ],
        }),
        attachments: input.attachments,
    });
}

/** An extension or charge was paid after it was cancelled or expired. Its refund voucher follows in its own email. */
export async function sendUnappliedPaymentRefundCustomer(input: {
    toEmail: string;
    toName?: string | null;
    label: string;
    studioName: string;
    startDate: string;
    startTime: string;
    endTime: string;
    amount: number;
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `Your ContCave payment is being refunded: ${input.studioName}`,
        html: buildReservationEmailHtml({
            greetingName: input.toName || "there",
            intro: `The ${input.label} at ${input.studioName} was already closed when your payment of ${formatInr(input.amount)} arrived, so we are refunding it in full to your original payment method.`,
            studioName: input.studioName,
            startDate: input.startDate,
            startTime: input.startTime,
            endTime: input.endTime,
            totalPrice: input.amount,
            amountLabel: "Refund",
            detailsHeading: "Booking details",
            nextSteps: ["Your booking itself has not changed.", "Refunds usually reach you within 5 to 7 business days, depending on your bank."],
        }),
    });
}

/** The voucher exists only once the bank confirms the refund. */
function refundDocumentNote(attachments?: AttachmentInput[]) {
    return attachments?.length ? "the refund voucher is attached for your records" : "the refund document follows in a separate email";
}

/** A confirmed booking was cancelled (by the customer, the studio or ContCave); the refund voucher(s) are attached once they exist. */
export async function sendBookingCancelledCustomer(input: {
    toEmail: string;
    toName?: string;
    studioName: string;
    startDate: string;
    startTime: string;
    endTime: string;
    paid: number;
    refund: number;
    cancellationFee: number;
    reason: string;
    attachments: AttachmentInput[];
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `Your ContCave booking is cancelled: ${input.studioName}`,
        html: buildReservationEmailHtml({
            greetingName: input.toName || "there",
            intro: input.refund > 0
                ? `Your booking at ${input.studioName} is cancelled. ${formatInr(input.refund)} is being refunded to your original payment method, and ${refundDocumentNote(input.attachments)}.`
                : `Your booking at ${input.studioName} is cancelled. Under the cancellation policy no refund is due, and your tax invoice follows in a separate email.`,
            studioName: input.studioName,
            startDate: input.startDate,
            startTime: input.startTime,
            endTime: input.endTime,
            totalPrice: input.refund,
            amountLines: [
                { label: "Paid", amount: input.paid },
                ...(input.cancellationFee > 0 ? [{ label: "Cancellation fee", amount: input.cancellationFee }] : []),
            ],
            amountLabel: "Refund",
            detailsHeading: "Cancellation details",
            nextSteps: [
                `Reason: ${input.reason}`,
                ...(input.refund > 0 ? ["Refunds usually reach you within 5 to 7 business days, depending on your bank."] : []),
                ...(input.refund > 0 && input.refund < input.paid ? ["Your tax invoice for the amount kept follows in a separate email."] : []),
            ],
        }),
        attachments: input.attachments,
    });
}

export async function sendBookingCancelledOwner(input: {
    toEmail: string;
    toName?: string;
    studioName: string;
    bookingId: string;
    startDate: string;
    startTime: string;
    endTime: string;
    bookingValue: number;
    reason: string;
    studioPaid: boolean;
    timeBlocked: boolean;
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `Booking cancelled: ${input.studioName}`,
        html: buildReservationEmailHtml({
            greetingName: input.toName || "there",
            intro: `Booking ${input.bookingId} at ${input.studioName} is cancelled and the slot ${input.timeBlocked ? "stays blocked" : "is free again"}. ${input.studioPaid
                ? "Your share of the cancellation charge is paid out with your next payouts."
                : "No payout is due for this booking."}`,
            studioName: input.studioName,
            startDate: input.startDate,
            startTime: input.startTime,
            endTime: input.endTime,
            totalPrice: input.bookingValue,
            amountLabel: "Booking value",
            detailsHeading: "Cancellation details",
            nextSteps: [`Reason: ${input.reason}`],
        }),
    });
}

export async function sendPayoutProcessedOwner(input: {
    toEmail: string;
    toName?: string;
    studioName: string;
    bookingId?: string | null;
    bookingDate: string;
    payoutAmount: number;
    deductions?: Array<{ label: string; amount: number }>;
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `ContCave payout processed: ${input.studioName}`,
        html: buildReservationEmailHtml({
            greetingName: input.toName || "there",
            intro: `Your payout for ${input.studioName} has been processed for settlement to your registered bank account.`,
            studioName: input.studioName,
            startDate: input.bookingDate,
            startTime: "",
            endTime: "",
            totalPrice: input.payoutAmount,
            amountLines: input.deductions,
            amountLabel: input.deductions ? "Net paid" : "Payout",
            detailsHeading: "Payout Details",
            nextSteps: [
                input.bookingId
                    ? `Booking ID: ${input.bookingId}`
                    : "You can review this payout from your dashboard.",
                "Settlement timing depends on your Cashfree schedule and bank processing timelines.",
            ],
        }),
    });
}

export async function sendDamageClaimRejectedOwner(toEmail: string, input: {
    ownerName: string;
    listingTitle: string;
    bookingId: string;
    bookingDate: string;
    amount: number;
    reason: string;
}) {
    await sendEmail({
        toEmail,
        toName: input.ownerName,
        subject: `Damage claim not approved: ${input.listingTitle}`,
        html: buildReservationEmailHtml({
            greetingName: input.ownerName,
            intro: `ContCave did not approve your damage claim for booking ${input.bookingId}, so the customer was not asked to pay it.`,
            studioName: input.listingTitle,
            startDate: input.bookingDate,
            startTime: "",
            endTime: "",
            totalPrice: input.amount,
            amountLabel: "Claimed",
            detailsHeading: "Claim details",
            nextSteps: [
                `Reason: ${input.reason}`,
                "You can send a new claim with a bill or quote for the actual cost of the damage from your reservations dashboard.",
            ],
        }),
    });
}

export async function sendNoShowCustomer(input: {
    toEmail: string;
    toName: string;
    studioName: string;
    bookingId: string;
    startDate: string;
    startTime: string;
    endTime: string;
    totalPrice: number;
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName,
        subject: `Marked as a no-show: ${input.studioName}`,
        html: buildReservationEmailHtml({
            greetingName: input.toName,
            intro: `${input.studioName} told us nobody came for booking ${input.bookingId}. Under the cancellation policy a no-show is not refunded.`,
            studioName: input.studioName,
            startDate: input.startDate,
            startTime: input.startTime,
            endTime: input.endTime,
            totalPrice: input.totalPrice,
            amountLabel: "Paid",
            detailsHeading: "Booking details",
            nextSteps: ["If you were there, reply to this email within 24 hours with a photo or message from the session, and we will check it with the studio."],
        }),
    });
}

export async function sendBankDetailsChangedOwner(input: { toEmail: string; toName: string }) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName,
        subject: "Your ContCave payout account was changed",
        html: buildNoticeEmailHtml(input.toName, [
            "The bank account for your ContCave payouts was just changed.",
            "Payouts are paused for 3 days while the new account settles in, then sent to it.",
            "If you didn't make this change, reset your password and reply to this email right away.",
        ]),
    });
}

export async function sendCuratedOutreachEmail(input: {
    toEmail: string;
    studioName: string;
    city: string;
    listingId: string;
}) {
    const rawWa = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "").replace(
        /\D/g,
        "",
    );
    const waNumber = rawWa.length === 10 ? `91${rawWa}` : rawWa;
    const contactEmail =
        process.env.MAILERSEND_FROM_EMAIL ?? "info@contcave.com";
    const baseUrl = getValidatedBaseUrl();

    const html = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/><title>${escapeEmailHtml(input.studioName)} is now on ContCave</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#374151;">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px;">
    <table width="100%" style="max-width:560px;background:#ffffff;border-radius:8px;padding:32px;"><tr><td style="font-size:15px;line-height:1.7;">
      <p>Hi ${escapeEmailHtml(input.studioName)} team,</p>
      <p>Good news: <strong>${escapeEmailHtml(input.studioName)}</strong> is now listed on <strong>ContCave</strong>, where brands and creators in ${escapeEmailHtml(input.city)} discover and book studios for shoots.</p>
      <p>This is a <strong>ContCave Curated</strong> listing. We set it up using your publicly available details so brands can start finding you right away. It's free, and there's no commitment.</p>

      <table cellpadding="0" cellspacing="0" style="margin:24px 0;"><tr><td style="background:#b45309;border-radius:6px;">
        <a href="${baseUrl}/studio/${escapeEmailHtml(input.listingId)}" style="display:inline-block;padding:12px 24px;color:#ffffff;text-decoration:none;font-weight:bold;">View your listing</a>
      </td></tr></table>

      <p><strong>Take 5 minutes to make it yours.</strong> Brands shortlist studios with clear pricing and good photos first. Send us:</p>
      <ul style="padding-left:20px;margin-top:0;">
        <li>Your hourly / day rates</li>
        <li>A few of your best studio photos</li>
        <li>Key equipment, amenities and setups</li>
      </ul>
      <p>Just reply to this email${waNumber ? `, or message us on WhatsApp at <a href="https://wa.me/${escapeEmailHtml(waNumber)}" style="color:#b45309;">+${escapeEmailHtml(waNumber)}</a>` : ""}. We'll update it for you. If you'd like to go further with a full partnership, we're happy to walk you through it.</p>

      <p>Thanks,<br/>Team ContCave<br/>
        <a href="mailto:${escapeEmailHtml(contactEmail)}" style="color:#b45309;">${escapeEmailHtml(contactEmail)}</a> · <a href="https://contcave.com" style="color:#b45309;">contcave.com</a>
      </p>

      <p style="color:#9ca3af;font-size:12px;border-top:1px solid #e5e7eb;padding-top:16px;margin-top:24px;">
        Details not right, or you'd prefer not to be listed? Reply to this email and we'll correct or remove it within 48 hours.
      </p>
    </td></tr></table>
  </td></tr></table>
</body>
</html>`;

    await sendEmail({
        toEmail: input.toEmail,
        toName: `${input.studioName} Team`,
        subject: `We've listed ${input.studioName} on ContCave`,
        html,
    });
}

function buildNoticeEmailHtml(name: string, paragraphs: string[]): string {
    return `
  <!DOCTYPE html>
  <html>
  <body style="margin:0;padding:0;background:#f9fafb;font-family:Arial,sans-serif;">
    <table width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td align="center" style="padding:24px 16px;">
          <table width="100%" style="max-width:480px;background:#ffffff;border-radius:8px;padding:32px;">
            <tr>
              <td style="color:#374151;font-size:15px;line-height:1.6;">
                <img src="${getValidatedBaseUrl()}/assets/logo.png" alt="ContCave" style="height:36px;width:auto;display:block;margin-bottom:24px;" />
                <p>Hi ${escapeEmailHtml(name)},</p>
                ${paragraphs.map((text) => `<p>${escapeEmailHtml(text)}</p>`).join("")}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>`;
}

function getReservationFailedTemplate(
    name: string,
    orderId: string,
): string {
    return `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="UTF-8" />
    <title>Booking Payment Failed</title>
  </head>
  <body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#374151;">
    <table width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td align="center" style="padding:40px 0;">
          <table width="100%" style="max-width:480px;background:#ffffff;border-radius:8px;padding:32px;">
            <tr>
              <td style="color:#374151;font-size:15px;line-height:1.6;">
                <div style="margin-bottom:24px;text-align:left;">
                  <img src="${getValidatedBaseUrl()}/assets/logo.png" alt="ContCave" style="height:36px;width:auto;display:block;" />
                </div>
                <p>Hi ${escapeEmailHtml(name)},</p>
                <p>We were unable to process payment for your booking request (Order ID: <strong>${escapeEmailHtml(orderId)}</strong>).</p>
                <p>If your bank shows a debit for this attempt, the amount will be reversed or refunded to your original payment method. Processing times vary by bank and payment provider.</p>
                <p>You can return to ContCave to try the booking again.</p>
                <div style="text-align:center;margin:32px 0;">
                  <a href="${getValidatedBaseUrl()}/studios"
                     style="background:#000000;color:#ffffff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600;display:inline-block;">
                    Try Booking Again
                  </a>
                </div>
                <p style="font-size:14px;color:#6b7280;">If you need assistance, feel free to reply to this email.</p>
                <hr style="border:none;border-top:1px solid #e5e7eb;margin:32px 0;" />
                <p style="font-size:13px;color:#9ca3af;margin:0;">ContCave by Arkanet Ventures LLP.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>
  `;
}

export async function sendReservationFailedEmail(input: {
    toEmail: string;
    toName?: string;
    orderId: string;
    attachments?: AttachmentInput[];
}) {
    await sendEmail({
        toEmail: input.toEmail,
        toName: input.toName || "",
        subject: `Payment failed for your booking: Order #${input.orderId}`,
        html: getReservationFailedTemplate(
            input.toName || "there",
            input.orderId,
        ),
        attachments: input.attachments,
    });
}
