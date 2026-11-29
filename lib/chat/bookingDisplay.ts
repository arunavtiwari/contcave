import {
  calculateDurationInHours,
  formatBookingDateValue,
  formatDisplayTime,
} from "@/lib/chat/displayUtils";
import type { ChatBooking, SelectedAddon } from "@/lib/chat/types";

export function formatTimeString(timeStr: string): string {
  return timeStr ? formatDisplayTime(timeStr) : "";
}

export type SummaryLine = { label: string; value: string };

export type BookingSummaryInput = {
  startDate: string;
  startTime: string;
  endTime: string;
  totalPrice: number;
  selectedAddons: unknown;
};

export function bookingSummary(booking: BookingSummaryInput) {
  const addons = normalizeAddons(booking.selectedAddons);
  const addonsCharge = addons.reduce((sum, addon) => sum + addon.qty * addon.price, 0);
  const duration = calculateDurationInHours(booking.startTime, booking.endTime);
  const details: SummaryLine[] = [
    { label: "Date", value: formatBookingDateValue(booking.startDate) },
    {
      label: "Time",
      value: booking.startTime && booking.endTime
        ? `${formatTimeString(booking.startTime)} – ${formatTimeString(booking.endTime)}`
        : "—",
    },
    { label: "Duration", value: duration > 0 ? `${duration} ${duration === 1 ? "hour" : "hours"}` : "—" },
  ];
  const charges = [
    { label: "Studio", amount: Math.max(0, booking.totalPrice - addonsCharge) },
    ...addons.map((addon) => ({
      label: addon.qty > 1 ? `${addon.name} × ${addon.qty}` : addon.name,
      amount: addon.qty * addon.price,
    })),
  ];

  return { details, charges, total: booking.totalPrice };
}

function normalizeAddons(value: ChatBooking["selectedAddons"]): SelectedAddon[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => {
    if (!item || typeof item !== "object") {
      return [];
    }

    const candidate = item as Partial<SelectedAddon>;
    const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
    const qty = typeof candidate.qty === "number" && Number.isFinite(candidate.qty) ? candidate.qty : 0;
    const price = typeof candidate.price === "number" && Number.isFinite(candidate.price) ? candidate.price : 0;

    if (!name || qty <= 0 || price < 0) {
      return [];
    }

    return [{ name, qty, price }];
  });
}
