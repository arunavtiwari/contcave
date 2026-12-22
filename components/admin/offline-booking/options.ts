import type { SelectOption } from "@/components/ui/Select";

export const PAYMENT_METHOD_OPTIONS: SelectOption[] = [
  { value: "Bank Transfer (NEFT/RTGS/IMPS)", label: "Bank transfer (NEFT / RTGS / IMPS)" },
  { value: "UPI (GPay/PhonePe/Paytm)", label: "UPI (Google Pay / PhonePe / Paytm)" },
  { value: "Cash", label: "Cash" },
  { value: "Credit/Debit Card (POS)", label: "Credit / debit card (card machine / POS)" },
  { value: "Cheque", label: "Cheque / demand draft" },
  { value: "Other Offline Method", label: "Other offline method" },
];

export const BOOKING_MODE_OPTIONS: SelectOption[] = [
  { value: "HOURLY", label: "Hourly booking" },
  { value: "PACKAGE", label: "Package booking" },
];

export const NON_GST_MODEL_OPTIONS: SelectOption[] = [
  { value: "principal", label: "B · principal (we resell at 88%)" },
  { value: "passthrough", label: "C · pass-through (what-if only)" },
];

export const PAYMENT_TERMS_PRESETS = [
  "100% advance payment received offline",
  "50% advance received, balance payable on shoot day",
  "Full payment settled post-shoot",
  "Net 15 days payment terms",
];

export const TIME_OPTIONS: SelectOption[] = Array.from({ length: 48 }, (_, i) => {
  const totalMinutes = i * 30;
  const hour = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;
  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  const timeStr = `${String(displayHour).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${period}`;
  return { value: timeStr, label: timeStr };
});
