import type { GuestCheckoutDetails } from "@/components/modals/BookingSummaryModal";
import { openCashfreeCheckout } from "@/components/payments/cashfreeCheckout";

export type SelectedAddon = { price: number; qty?: number };

export interface BookingCheckoutPayload {
  listingId: string;
  startDate: string;
  startTime: string;
  endTime: string;
  totalPrice: number;
  selectedAddons: SelectedAddon[];
  instantBooking: boolean;
  billingDetailId?: string | null;
  pax: number;
  shootType?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerStateCode: string;
  customerAddress?: string;
  guestBilling?: GuestCheckoutDetails["billing"];
  setIds?: string[];
  setPackageId?: string | null;
  pricingSnapshot?: unknown;
  selectedPackage?: {
    title: string;
    offeredPrice: number;
    durationHours: number;
  };
}

export async function startBookingCheckout(payload: BookingCheckoutPayload, signal: AbortSignal) {
  const res = await fetch("/api/payments/cashfree/process", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  const j = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    data?: { tId?: string; paymentSessionId?: string; mode?: "sandbox" | "production"; guestAccess?: string };
    message?: string;
    error?: string;
  };

  const tId = j?.data?.tId;
  const sessionId = j?.data?.paymentSessionId;
  const mode = j?.data?.mode || "sandbox";

  if (!res.ok || !sessionId)
    throw new Error(j?.error || j?.message || "Failed to create reservation");

  if (process.env.NEXT_PUBLIC_E2E_BYPASS_CASHFREE_CHECKOUT === "true" && tId) {
    const simulated = await fetch("/api/payments/cashfree/e2e-complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tid: tId }),
      signal,
    });
    const simulatedJson = (await simulated.json().catch(() => ({}))) as { error?: string; message?: string };
    if (!simulated.ok) {
      throw new Error(simulatedJson.error || simulatedJson.message || "Failed to simulate payment");
    }
    const guestAccess = j?.data?.guestAccess;
    window.location.assign(
      `/payments/cashfree/return?tid=${encodeURIComponent(tId)}${guestAccess ? `&g=${encodeURIComponent(guestAccess)}` : ""}`
    );
    return;
  }

  await openCashfreeCheckout({ paymentSessionId: sessionId, mode });
}
