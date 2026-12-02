import { Receiver } from "@upstash/qstash";
import { formatInTimeZone } from "date-fns-tz";
import { NextResponse } from "next/server";

import { isE2eEffectDisabled } from "@/lib/e2e-guards";
import { getPreviousMonthPeriod, InvoiceService } from "@/lib/invoice/service";
import { sendBookingReminderForReservation, sendBookingReminders } from "@/lib/maintenance/bookingReminders";
import { processAndRecordMaintenanceJob } from "@/lib/maintenance/logger";
import { runDueSplits } from "@/lib/maintenance/payoutSplits";
import { autoCompleteEndedReservations, expireAdditionalCharges, expireExtensionRequests, sendExtensionNudges } from "@/lib/maintenance/postBooking";
import { assertNoFailedMaintenanceResults } from "@/lib/maintenance/results";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import { RefundService } from "@/lib/refund/service";
import { CancellationService } from "@/lib/reservation/cancellation";
import { ReservationService } from "@/lib/reservation/service";
import { ReviewReminderService } from "@/lib/review/reminders";
import { refreshSearchDocs } from "@/lib/search/searchDoc";
import { executeMediaDeletion } from "@/lib/storage/mediaDeletion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QSTASH_JOBS = [
  "pending-approval-expiry",
  "extension-expiry",
  "additional-charge-expiry",
  "auto-complete",
  "booking-reminder",
  "review-reminder",
  "post-booking-fast",
  "post-booking-complete",
  "booking-reminders",
  "payout-splits",
  "invoice-retry",
  "month-end-invoices",
  "delete-media",
  "search-index-refresh",
  "search-index-listing",
] as const;

type QstashJob = (typeof QSTASH_JOBS)[number];

function isQstashJob(value: unknown): value is QstashJob {
  return (QSTASH_JOBS as readonly unknown[]).includes(value);
}

function isObjectId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
}

function isFirstDayInIndia(date = new Date()) {
  const today = formatInTimeZone(date, "Asia/Kolkata", "dd");
  return today === "01";
}

async function handleQstashJob(body: {
  job?: unknown;
  reservationId?: unknown;
  extensionId?: unknown;
  chargeId?: unknown;
  refs?: unknown;
  ownerId?: unknown;
  listingId?: unknown;
} | null) {
  if (!body || !isQstashJob(body.job)) {
    return NextResponse.json({ success: false, error: "Unknown QStash job" }, { status: 400 });
  }

  const startTime = Date.now();
  let rawResult: unknown = null;
  let executionError: unknown = null;

  try {
    if (body.job === "pending-approval-expiry") {
      if (!isObjectId(body.reservationId)) return NextResponse.json({ success: false, error: "A valid reservationId is required" }, { status: 400 });
      const results = await ReservationService.expirePendingApprovalReservations(new Date(), body.reservationId);
      assertNoFailedMaintenanceResults(results);
      rawResult = results;
    } else if (body.job === "extension-expiry") {
      if (!isObjectId(body.extensionId)) return NextResponse.json({ success: false, error: "A valid extensionId is required" }, { status: 400 });
      const results = await expireExtensionRequests(1, body.extensionId);
      rawResult = results;
    } else if (body.job === "additional-charge-expiry") {
      if (!isObjectId(body.chargeId)) return NextResponse.json({ success: false, error: "A valid chargeId is required" }, { status: 400 });
      const results = await expireAdditionalCharges(1, body.chargeId);
      rawResult = results;
    } else if (body.job === "auto-complete") {
      if (!isObjectId(body.reservationId)) return NextResponse.json({ success: false, error: "A valid reservationId is required" }, { status: 400 });
      const results = await autoCompleteEndedReservations(1, body.reservationId);
      assertNoFailedMaintenanceResults(results);
      rawResult = results;
    } else if (body.job === "booking-reminder") {
      if (!isObjectId(body.reservationId)) return NextResponse.json({ success: false, error: "A valid reservationId is required" }, { status: 400 });
      rawResult = await sendBookingReminderForReservation(body.reservationId);
    } else if (body.job === "review-reminder") {
      if (!isObjectId(body.reservationId)) return NextResponse.json({ success: false, error: "A valid reservationId is required" }, { status: 400 });
      rawResult = await ReviewReminderService.sendForReservation(body.reservationId);
    } else if (body.job === "search-index-listing") {
      if (!isObjectId(body.listingId)) return NextResponse.json({ success: false, error: "A valid listingId is required" }, { status: 400 });
      rawResult = await refreshSearchDocs([body.listingId]);
    } else if (
      isE2eEffectDisabled("E2E_DISABLE_RECURRING_QSTASH")
      || isE2eEffectDisabled("E2E_DISABLE_EMAIL_SEND")
    ) {
      return NextResponse.json({ success: true, job: body.job, skipped: "Recurring QStash jobs are disabled for E2E isolation" });
    } else {
      switch (body.job) {
        case "post-booking-fast": {
          const [nudges, extensions, charges, approvals, reviewReminders] = await Promise.all([
            sendExtensionNudges(200),
            expireExtensionRequests(200),
            expireAdditionalCharges(200),
            ReservationService.expirePendingApprovalReservations(),
            ReviewReminderService.sendDue(),
          ]);
          assertNoFailedMaintenanceResults([...nudges, ...extensions, ...charges, ...approvals]);
          rawResult = { nudges, extensions, charges, approvals, reviewReminders };
          break;
        }
        case "post-booking-complete": {
          const results = await autoCompleteEndedReservations(200);
          assertNoFailedMaintenanceResults(results);
          rawResult = results;
          break;
        }
        case "booking-reminders": {
          const results = await sendBookingReminders();
          assertNoFailedMaintenanceResults(results);
          rawResult = results;
          break;
        }
        case "payout-splits": {
          const results = await runDueSplits();
          assertNoFailedMaintenanceResults(results);
          rawResult = results;
          break;
        }
        case "invoice-retry": {
          const issued = await InvoiceService.issueMissingBookingEndInvoices(100);
          const refunds = await RefundService.documentPendingRefunds(100);
          const cancellationRefunds = await CancellationService.finishCancellationRefunds(50);
          const retried = await InvoiceService.retryPendingInvoiceEmails(100);
          const vouchers = await PaymentVoucherService.retryPendingVoucherEmails(100);
          assertNoFailedMaintenanceResults([...issued, ...refunds, ...cancellationRefunds, ...retried, ...vouchers]);
          rawResult = { issued, refunds, cancellationRefunds, retried, vouchers };
          break;
        }
        case "delete-media": {
          const rawRefs = Array.isArray(body.refs) ? body.refs : [];
          const ownerId = typeof body.ownerId === "string" ? body.ownerId : "";
          if (!ownerId || rawRefs.length === 0) {
            return NextResponse.json({ success: true, job: body.job, deleted: 0 });
          }
          const outcome = await executeMediaDeletion({ refs: rawRefs, ownerId });
          rawResult = outcome;
          break;
        }
        case "search-index-refresh": {
          rawResult = await refreshSearchDocs();
          break;
        }
        case "month-end-invoices": {
          if (!isFirstDayInIndia()) {
            return NextResponse.json({ success: true, job: body.job, skipped: "Monthly documents are issued on the 1st for the previous month" });
          }
          const period = getPreviousMonthPeriod();
          const results = await InvoiceService.processMonthlyOwnerInvoices({
            periodStart: period.start,
            periodEnd: period.end,
          });
          assertNoFailedMaintenanceResults(results);
          rawResult = results;
          break;
        }
      }
    }
  } catch (err) {
    executionError = err;
  }

  const summary = await processAndRecordMaintenanceJob(body.job, startTime, rawResult, executionError);

  if (!summary.success) {
    return NextResponse.json(
      {
        ...summary,
        raw: rawResult,
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ...summary,
    raw: rawResult,
  });
}

export async function POST(request: Request) {
  const devMode = process.env.NODE_ENV !== "production"
    && (process.env.QSTASH_DEV === "true" || process.env.QSTASH_DEV === "1");
  const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY;
  const signature = request.headers.get("Upstash-Signature");
  if ((!devMode && (!currentSigningKey || !nextSigningKey)) || !signature) {
    return NextResponse.json({ success: false, error: "QStash verification is not configured" }, { status: 503 });
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > 10_000) {
    return NextResponse.json({ success: false, error: "Request body too large" }, { status: 413 });
  }
  try {
    const receiver = devMode
      ? new Receiver({ devMode: true })
      : new Receiver({ currentSigningKey: currentSigningKey!, nextSigningKey: nextSigningKey! });
    const requestUrl = new URL(request.url);
    const verificationUrls = devMode
      ? [
          request.url,
          `${requestUrl.protocol}//localhost${requestUrl.port ? `:${requestUrl.port}` : ""}${requestUrl.pathname}`,
          `${requestUrl.protocol}//127.0.0.1${requestUrl.port ? `:${requestUrl.port}` : ""}${requestUrl.pathname}`,
        ]
      : [request.url];
    const valid = (await Promise.all(
      [...new Set(verificationUrls)].map((url) => receiver.verify({ body: rawBody, signature, url }).catch(() => false)),
    )).some(Boolean);
    if (!valid) return NextResponse.json({ success: false, error: "Invalid QStash signature" }, { status: 401 });
  } catch (error) {
    console.error("[QStash] Signature verification failed", error);
    return NextResponse.json({ success: false, error: "Invalid QStash signature" }, { status: 401 });
  }

  let body: { job?: unknown; reservationId?: unknown; extensionId?: unknown; chargeId?: unknown } | null;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
  }
  return await handleQstashJob(body);
}
