import "server-only";

import { formatInTimeZone } from "date-fns-tz";

import { isObjectId } from "@/lib/db/objectId";
import { isE2eEffectDisabled } from "@/lib/e2e-guards";
import { getPreviousMonthPeriod, InvoiceService } from "@/lib/invoice/service";
import { sendBookingReminderForReservation, sendBookingReminders } from "@/lib/maintenance/bookingReminders";
import { runDueSplits } from "@/lib/maintenance/payoutSplits";
import { autoCompleteEndedReservations, expireAdditionalCharges, expireExtensionRequests, sendExtensionNudges } from "@/lib/maintenance/postBooking";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { refundUnappliedPayments } from "@/lib/post-booking/unappliedPayment";
import { RefundService } from "@/lib/refund/service";
import { finishUnbookedRefunds } from "@/lib/refund/unbooked";
import { CancellationService } from "@/lib/reservation/cancellation";
import { ReservationService } from "@/lib/reservation/service";
import { ReviewReminderService } from "@/lib/review/reminders";
import { refreshSearchDocs } from "@/lib/search/searchDoc";
import { executeMediaDeletion } from "@/lib/storage/mediaDeletion";

import { runEveryStep } from "./steps";

type JobPayload = Record<string, unknown>;
type JobHandler = (payload: JobPayload) => Promise<unknown>;

export class InvalidJobPayloadError extends Error {}

export class JobSkipped {
  constructor(readonly reason: string) {}
}

function requireId(payload: JobPayload, field: string): string {
  const value = payload[field];
  if (typeof value !== "string" || !isObjectId(value)) throw new InvalidJobPayloadError(`A valid ${field} is required`);
  return value;
}

async function deleteMedia(payload: JobPayload) {
  const refs = Array.isArray(payload.refs) ? payload.refs : [];
  const ownerId = typeof payload.ownerId === "string" ? payload.ownerId : "";
  const sourceId = typeof payload.sourceId === "string" ? payload.sourceId : undefined;
  if (!ownerId || refs.length === 0) return { deleted: 0, failed: 0 };

  const outcome = await executeMediaDeletion({ refs, ownerId, sourceId });
  if (outcome.failed > 0) throw new Error(`${outcome.failed} media file(s) could not be deleted`);
  return outcome;
}

async function issueMonthEndInvoices() {
  if (formatInTimeZone(new Date(), "Asia/Kolkata", "dd") !== "01") {
    return new JobSkipped("Monthly documents are issued on the 1st for the previous month");
  }
  const period = getPreviousMonthPeriod();
  return await InvoiceService.processMonthlyOwnerInvoices({ periodStart: period.start, periodEnd: period.end });
}

/** Refunds come first, because an invoice waits for its booking's refunds. */
async function retryInvoiceWork() {
  return await runEveryStep([
    ["refunds", () => RefundService.documentPendingRefunds(100)],
    ["unbookedRefunds", () => finishUnbookedRefunds(50)],
    ["unappliedRefunds", () => refundUnappliedPayments(50)],
    ["cancellations", () => CancellationService.finishCancellations(50)],
    ["issued", () => InvoiceService.issueMissingBookingEndInvoices(100)],
    ["retried", () => InvoiceService.retryPendingInvoiceEmails(100)],
    ["payoutVouchers", () => PaymentVoucherService.issueMissingPayoutVouchers(100)],
    ["vouchers", () => PaymentVoucherService.retryPendingVoucherEmails(100)],
  ]);
}

async function runPostBookingSweep() {
  const [nudges, extensions, charges, approvals, reviewReminders] = await Promise.all([
    sendExtensionNudges(200),
    expireExtensionRequests(200),
    expireAdditionalCharges(200),
    ReservationService.expirePendingApprovalReservations(),
    ReviewReminderService.sendDue(),
  ]);
  return { nudges, extensions, charges, approvals, reviewReminders };
}

const SINGLE_RECORD_JOBS = new Map<string, JobHandler>([
  ["pending-approval-expiry", (payload) => ReservationService.expirePendingApprovalReservations(new Date(), requireId(payload, "reservationId"))],
  ["extension-expiry", (payload) => expireExtensionRequests(1, requireId(payload, "extensionId"))],
  ["additional-charge-expiry", (payload) => expireAdditionalCharges(1, requireId(payload, "chargeId"))],
  ["auto-complete", (payload) => autoCompleteEndedReservations(1, requireId(payload, "reservationId"))],
  ["booking-reminder", (payload) => sendBookingReminderForReservation(requireId(payload, "reservationId"))],
  ["review-reminder", (payload) => ReviewReminderService.sendForReservation(requireId(payload, "reservationId"))],
  ["search-index-listing", (payload) => refreshSearchDocs([requireId(payload, "listingId")])],
]);

const SWEEP_JOBS = new Map<string, JobHandler>([
  ["post-booking-fast", runPostBookingSweep],
  ["post-booking-complete", () => autoCompleteEndedReservations(200)],
  ["booking-reminders", sendBookingReminders],
  ["payout-splits", () => runDueSplits()],
  ["invoice-retry", retryInvoiceWork],
  ["month-end-invoices", issueMonthEndInvoices],
  ["delete-media", deleteMedia],
  ["search-index-refresh", () => refreshSearchDocs()],
]);

const areSweepsDisabled = () =>
  isE2eEffectDisabled("E2E_DISABLE_RECURRING_QSTASH") || isE2eEffectDisabled("E2E_DISABLE_EMAIL_SEND");

export function findJob(name: string): JobHandler | null {
  const single = SINGLE_RECORD_JOBS.get(name);
  if (single) return async (payload) => await single(payload);

  const sweep = SWEEP_JOBS.get(name);
  if (!sweep) return null;
  return async (payload) => areSweepsDisabled()
    ? new JobSkipped("Recurring QStash jobs are disabled for E2E isolation")
    : await sweep(payload);
}
