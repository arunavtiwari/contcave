import type { AdminStudioOption } from "@/lib/admin/offlineBooking";
import { istDateKey } from "@/lib/booking/dayAvailability";
import { calculateSetPricing } from "@/lib/pricing";
import type { CreateAdminOfflineBookingInput } from "@/schemas/offlineBooking";

export const DEFAULT_HOURS = 4;

export const offlineBookingDefaults = (now = new Date()): CreateAdminOfflineBookingInput => ({
  listingId: "",
  studioName: "",
  studioEmail: "",
  studioAddress: "",
  studioGst: "",
  customerName: "",
  customerPhone: "",
  customerEmail: "",
  customerGst: "",
  customerStateCode: "",
  customerAddress: "",
  customerCompanyName: "",
  customerBillingAddress: "",
  bookingDate: istDateKey(now),
  startTime: "10:00 AM",
  endTime: "02:00 PM",
  bookingType: "HOURLY",
  packageId: "",
  packageName: "",
  setIds: [],
  hoursBooked: DEFAULT_HOURS,
  price: 4000,
  paymentMadeVia: "Bank Transfer (NEFT/RTGS/IMPS)",
  paymentTerms: "100% advance payment received offline",
  internalNotes: "",
  commissionPercent: 12,
  nonGstModel: "principal",
  customStudioPrice: null,
  studioPan: "",
  studioHasNoPan: false,
});

export function calculateEndTime(startTime: string, hours: number): string {
  const match = startTime.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return startTime;

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const period = match[3].toUpperCase();
  if (period === "PM" && hour < 12) hour += 12;
  if (period === "AM" && hour === 12) hour = 0;

  const totalMinutes = hour * 60 + minute + Math.round(hours * 60);
  const endHour24 = Math.floor(totalMinutes / 60) % 24;
  const endMinute = totalMinutes % 60;
  const endPeriod = endHour24 >= 12 ? "PM" : "AM";
  const endDisplayHour = endHour24 === 0 ? 12 : endHour24 > 12 ? endHour24 - 12 : endHour24;

  return `${String(endDisplayHour).padStart(2, "0")}:${String(endMinute).padStart(2, "0")} ${endPeriod}`;
}

type HourlyStudio = Pick<AdminStudioOption, "id" | "price" | "hasSets" | "sets" | "additionalSetPricingType">;

export function hourlyBookingPrice(studio: HourlyStudio, setIds: string[], hours: number): number {
  if (studio.hasSets && studio.sets.length > 0 && setIds.length > 0) {
    const now = new Date().toISOString();
    return calculateSetPricing({
      baseHourlyRate: studio.price,
      durationMinutes: Math.max(1, Math.round(hours * 60)),
      selectedSetIds: setIds,
      sets: studio.sets.map((set) => ({
        ...set,
        listingId: studio.id,
        images: [],
        description: null,
        aesthetics: [],
        setFeatures: [],
        createdAt: now,
        updatedAt: now,
      })),
      pricingType: studio.additionalSetPricingType,
      selectedPackage: null,
    }).subtotal;
  }

  return Math.round((studio.price || 0) * hours);
}

export const withoutUnusedPackage = (data: CreateAdminOfflineBookingInput): CreateAdminOfflineBookingInput =>
  data.bookingType === "PACKAGE" ? data : { ...data, packageId: "", packageName: "" };
