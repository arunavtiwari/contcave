import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());

vi.mock("@/lib/notifications/external-delivery", () => ({ isExternalDeliveryDisabled: () => false }));
vi.mock("mailersend", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  MailerSend: class { email = { send }; },
}));

const templates = await import("@/lib/email/templates");

const NAME = `<script>alert("x")</script>`;
const ATTACHMENTS = [{ filename: "receipt.pdf", content: "JVBERi0=", disposition: "attachment" }];
const booking = {
  toEmail: "guest@example.test", toName: NAME, studioName: `Loft & ${NAME}`, startDate: "24 Dec 2026", startTime: "10:00 AM", endTime: "12:00 PM",
  totalPrice: 2832, studioLocation: "Connaught Place, Delhi", customerName: NAME, bookingId: "BKG-1", attachments: ATTACHMENTS,
};

const EMAILS: Record<string, { deliver: () => Promise<void>; shows: string[]; attached: boolean }> = {
  confirmedCustomer: { deliver: () => templates.sendReservationConfirmationCustomer(booking), shows: ["₹2,832", "24 Dec 2026", "payment receipt is attached"], attached: true },
  confirmedGuest: {
    deliver: () => templates.sendReservationConfirmationCustomer({ ...booking, guestAccess: { bookingUrl: "https://example.test/b?t=1&x=2", setPasswordUrl: "https://example.test/p" } }),
    shows: ["https://example.test/b?t=1&amp;x=2", "Set a password"], attached: true,
  },
  invoice: { deliver: () => templates.sendCustomerPaymentInvoice({ ...booking, paymentLabel: "BKG-1", amount: 2832 }), shows: ["tax invoice", "₹2,832"], attached: true },
  requestReceived: { deliver: () => templates.sendReservationReceivedCustomer(booking), shows: ["received your booking request"], attached: true },
  reviewReminder: { deliver: () => templates.sendReviewReminderCustomer({ ...booking, reviewUrl: "https://example.test/review" }), shows: ["https://example.test/review"], attached: false },
  confirmedOwner: { deliver: () => templates.sendReservationConfirmationOwner(booking), shows: ["₹2,832"], attached: true },
  rejected: { deliver: () => templates.sendReservationRejectedCustomer({ ...booking, rejectReason: "Closed" }), shows: ["Reason provided: Closed", "refund voucher is attached"], attached: true },
  requestCancelledOwner: { deliver: () => templates.sendReservationCancelledOwner({ ...booking, attachments: undefined }), shows: ["slot has been released"], attached: false },
  pendingOwner: { deliver: () => templates.sendReservationPendingOwner(booking), shows: ["approve or reject"], attached: false },
  requestRefunded: { deliver: () => templates.sendReservationRefundCustomer({ ...booking, attachments: [] }), shows: ["refund document follows in a separate email"], attached: false },
  cancelledCustomer: {
    deliver: () => templates.sendBookingCancelledCustomer({ ...booking, paid: 2832, refund: 1416, cancellationFee: 0, reason: "Plans changed" }),
    shows: ["₹1,416", "₹2,832", "Plans changed", "invoice for the amount kept"], attached: true,
  },
  cancelledWithFee: {
    deliver: () => templates.sendBookingCancelledCustomer({ ...booking, paid: 2832, refund: 2766.86, cancellationFee: 65.14, reason: "Plans changed" }),
    shows: ["₹2,766.86", "Cancellation fee", "₹65.14", "invoice for the amount kept"], attached: true,
  },
  cancelledNoRefund: { deliver: () => templates.sendBookingCancelledCustomer({ ...booking, paid: 2832, refund: 0, cancellationFee: 0, reason: "Late", attachments: [] }), shows: ["no refund is due"], attached: false },
  cancelledOwner: { deliver: () => templates.sendBookingCancelledOwner({ ...booking, bookingValue: 2832, reason: "Late", studioPaid: true, timeBlocked: false }), shows: ["Your share of the cancellation charge", "free again"], attached: false },
  cancelledByOwner: { deliver: () => templates.sendBookingCancelledOwner({ ...booking, bookingValue: 2832, reason: "Studio", studioPaid: false, timeBlocked: true }), shows: ["stays blocked"], attached: false },
  unappliedPayment: { deliver: () => templates.sendUnappliedPaymentRefundCustomer({ ...booking, label: "extension", amount: 590 }), shows: ["already closed when your payment of ₹590", "refunding it in full"], attached: false },
  noShow: { deliver: () => templates.sendNoShowCustomer(booking), shows: ["not refunded", "If you were there", "₹2,832"], attached: false },
  bankChanged: { deliver: () => templates.sendBankDetailsChangedOwner({ toEmail: "host@example.test", toName: NAME }), shows: ["paused for 3 days", "reset your password"], attached: false },
  payout: {
    deliver: () => templates.sendPayoutProcessedOwner({ ...booking, bookingDate: "24 Dec 2026", payoutAmount: 2000, deductions: [{ label: "Recovery", amount: -100 }] }),
    shows: ["₹2,000", "− ₹100", "Net paid"], attached: false,
  },
  damageRejected: {
    deliver: () => templates.sendDamageClaimRejectedOwner("host@example.test", { ownerName: NAME, listingTitle: "Loft", bookingId: "BKG-1", bookingDate: "24 Dec 2026", amount: 500, reason: "No bill" }),
    shows: ["₹500", "No bill"], attached: false,
  },
  curatedOutreach: { deliver: () => templates.sendCuratedOutreachEmail({ toEmail: "studio@example.test", studioName: NAME, city: "Delhi", listingId: "a".repeat(24) }), shows: ["Delhi"], attached: false },
  paymentFailed: { deliver: () => templates.sendReservationFailedEmail({ toEmail: "guest@example.test", toName: NAME, orderId: "tid_1" }), shows: ["tid_1"], attached: false },
};

describe("emails", () => {
  beforeEach(() => {
    vi.stubEnv("MAILERSEND_API_KEY", "key");
    vi.stubEnv("MAILERSEND_FROM_EMAIL", "bookings@example.test");
    vi.stubEnv("NEXT_PUBLIC_SUPPORT_WHATSAPP", "9999999999");
    vi.stubEnv("APP_URL", "https://example.test");
    vi.stubEnv("NEXTAUTH_URL", "https://example.test");
    send.mockReset();
  });

  it("covers every email the app sends", () => {
    const senders = Object.keys(templates).filter((name) => name.startsWith("send"));
    const covered = Object.values(EMAILS).map(({ deliver }) => String(deliver));
    expect(senders.filter((sender) => !covered.some((source) => source.includes(sender)))).toEqual([]);
  });

  it.each(Object.entries(EMAILS))("%s reaches the mail provider complete and escaped", async (_name, { deliver, shows, attached }) => {
    await deliver();
    expect(send).toHaveBeenCalledTimes(1);
    const { to, from, subject, html, attachments } = send.mock.calls[0][0];
    expect(to[0].email).toMatch(/@example\.test$/);
    expect(from.email).toBe("bookings@example.test");
    expect(subject).toBeTruthy();
    for (const text of shows) expect(html).toContain(text);
    expect(html).not.toMatch(/undefined|NaN|\[object|Invalid Date/);
    expect(html).not.toContain("<script>");
    expect(attachments?.length ?? 0).toBe(attached ? 1 : 0);
  });
});
