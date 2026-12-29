import type { Prisma } from "@prisma/client";

import prisma from "@/lib/prismadb";

type MaintenanceItem = {
  id: string;
  status: string;
  ok?: boolean;
  error?: string;
  source?: string;
};

export interface MaintenanceExecutionSummary {
  success: boolean;
  job: string;
  actionTaken: boolean;
  itemsProcessed: number;
  itemsModified: number;
  summary: string;
  durationMs: number;
  details?: MaintenanceItem[];
  error?: string;
}

const ITEM_ID_FIELDS = ["id", "invoiceId", "reservationId", "chargeId", "extensionId"] as const;
const UNCHANGED_STATUSES = new Set(["skipped", "already_sent"]);

const SUMMARIES = new Map<string, (count: number) => string>([
  ["auto-complete", (count) => `Auto-completed ${count} booking(s)`],
  ["post-booking-complete", (count) => `Auto-completed ${count} booking(s)`],
  ["pending-approval-expiry", (count) => `Auto-cancelled ${count} expired pending approval booking(s)`],
  ["extension-expiry", (count) => `Expired ${count} pending extension request(s)`],
  ["additional-charge-expiry", (count) => `Expired ${count} pending additional charge(s)`],
  ["booking-reminder", (count) => `Sent ${count} booking reminder(s) via WhatsApp`],
  ["booking-reminders", (count) => `Sent ${count} booking reminder(s) via WhatsApp`],
  ["review-reminder", (count) => `Sent ${count} review reminder email(s)`],
  ["payout-splits", (count) => `Processed ${count} payout split(s) via Cashfree`],
  ["invoice-retry", (count) => `Retried ${count} pending invoice email(s)`],
  ["month-end-invoices", (count) => `Generated ${count} month-end owner invoice(s)`],
  ["listing-draft-cleanup", (count) => `Marked or deleted ${count} abandoned listing draft(s)`],
  ["missing-photo-sizes", (count) => `Created missing sizes for ${count} photo(s)`],
  ["delete-media", (count) => `Deleted ${count} file(s) nothing uses`],
  ["post-booking-fast", (count) => `Executed fast maintenance: modified ${count} item(s)`],
]);

function toItem(value: unknown, source?: string): MaintenanceItem {
  if (!value || typeof value !== "object") return { id: "unknown", status: String(value), ...(source ? { source } : {}) };

  const record = value as Record<string, unknown>;
  const ok = typeof record.ok === "boolean" ? record.ok : undefined;
  const statusFromOk = ok === undefined ? "processed" : ok ? "sent" : "failed";
  const idField = ITEM_ID_FIELDS.find((field) => record[field]);
  return {
    id: idField ? String(record[idField]) : "unknown",
    status: String(record.status || statusFromOk),
    ...(ok === undefined ? {} : { ok }),
    ...(record.error ? { error: String(record.error) } : {}),
    ...(source ? { source } : {}),
  };
}

function toItems(result: unknown): MaintenanceItem[] {
  if (!result || typeof result !== "object") return [];
  if (Array.isArray(result)) return result.map((item) => toItem(item));

  const groups = Object.entries(result).filter((entry): entry is [string, unknown[]] => Array.isArray(entry[1]));
  if (groups.length > 0) return groups.flatMap(([source, items]) => items.map((item) => toItem(item, source)));

  const isSingleItem = "status" in result || ITEM_ID_FIELDS.some((field) => field in result);
  return isSingleItem ? [toItem(result)] : [];
}

const hasFailed = (item: MaintenanceItem) => item.ok === false || item.status.toLowerCase() === "failed";
const wasModified = (item: MaintenanceItem) => !hasFailed(item) && !UNCHANGED_STATUSES.has(item.status.toLowerCase());

function describeError(executionError: unknown, failed: MaintenanceItem[]): string | undefined {
  if (executionError) return executionError instanceof Error ? executionError.message : String(executionError);
  if (failed.length === 0) return undefined;
  const reason = failed.find((item) => item.error)?.error;
  return `${failed.length} item(s) failed${reason ? `: ${reason}` : ""}`;
}

function describeRun(job: string, processed: number, modified: number, error?: string): string {
  const outcome = SUMMARIES.get(job)?.(modified) ?? `Modified ${modified} record(s) for ${job}`;
  if (error) return modified > 0 ? `${outcome}; ${error}` : `Error during ${job}: ${error}`;
  if (modified > 0) return outcome;
  return processed === 0 ? "0 records due - skipped" : `Processed ${processed} record(s) - all skipped`;
}

export async function processAndRecordMaintenanceJob(
  job: string,
  startTime: number,
  result: unknown,
  executionError?: unknown
): Promise<MaintenanceExecutionSummary> {
  const items = toItems(result);
  const failed = items.filter(hasFailed);
  const itemsModified = items.filter(wasModified).length;
  const notableItems = items.filter((item) => hasFailed(item) || wasModified(item));
  const error = describeError(executionError, failed);
  const durationMs = Math.max(1, Date.now() - startTime);
  const summary = describeRun(job, items.length, itemsModified, error);

  if (itemsModified > 0 || error) {
    const status = !error ? "SUCCESS" : itemsModified > 0 ? "PARTIAL" : "FAILED";
    const details = notableItems.length > 0 ? notableItems : [{ error: error ?? null }];
    try {
      await prisma.maintenanceJobLog.create({
        data: {
          jobName: job,
          status,
          itemsProcessed: items.length,
          itemsModified,
          summary,
          details: details satisfies Prisma.InputJsonValue,
          error: error ?? null,
          durationMs,
        },
      });
    } catch (logError) {
      console.error("[MaintenanceLogger] Failed to write job log to database:", logError);
    }
  }

  return {
    success: !error,
    job,
    actionTaken: itemsModified > 0,
    itemsProcessed: items.length,
    itemsModified,
    summary,
    durationMs,
    details: notableItems.length > 0 ? notableItems : undefined,
    error,
  };
}
