import type { AdminBookingDetail, AdminBookingRow } from "@/app/actions/adminBookingActions";
import { formatISTDate } from "@/lib/utils";

export function documentStatusVariant(status: string) {
  if (["SUCCESS", "EMAIL_SENT", "STORED", "GENERATED"].includes(status)) return "success";
  if (["FAILED", "EMAIL_FAILED", "DELIVERY_BLOCKED"].includes(status)) return "destructive";
  return "warning";
}

export function formatDateTimeRange(booking: AdminBookingRow) {
  return `${formatISTDate(booking.startDate)} | ${booking.startTime} - ${booking.endTime}`;
}

export function gstModelLabel(value: AdminBookingDetail["gstModel"]) {
  if (value === "GST_STUDIO_AGENT") return "GST Studio";
  if (value === "NON_GST_PRINCIPAL") return "Non-GST";
  return "Unknown";
}

export function gstModelVariant(value: AdminBookingDetail["gstModel"]) {
  if (value === "GST_STUDIO_AGENT") return "success";
  if (value === "NON_GST_PRINCIPAL") return "warning";
  return "secondary";
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function normalizeAddons(value: unknown) {
  return asArray(value)
    .map((item) => {
      const record = asRecord(item);
      const name = typeof record.name === "string" ? record.name : "";
      if (!name) return null;
      return {
        name,
        qty: Number(record.qty || 1),
        price: Number(record.price || 0),
      };
    })
    .filter((item): item is { name: string; qty: number; price: number } => Boolean(item));
}
