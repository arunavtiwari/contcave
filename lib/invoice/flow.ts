import type { InvoiceFlow, SellerType } from "@prisma/client";

import { type SellerSnapshot, sellerSnapshot } from "./sellerSnapshot";

/** Parses `GST_V2_GO_LIVE_AT`; unset or not an ISO date-time means the V2 flow never starts. */
export function parseGoLiveAt(value: string | undefined): Date | null {
  if (!value?.trim()) return null;
  const date = new Date(value.trim());
  return Number.isFinite(date.getTime()) ? date : null;
}

/** First payments at or after this instant follow the V2 document flow. */
const GST_V2_GO_LIVE_AT = parseGoLiveAt(process.env.GST_V2_GO_LIVE_AT);

const sellerTypeFor = (gstOwnedBy: string | null | undefined): SellerType | null =>
  gstOwnedBy === "STUDIO" || gstOwnedBy === "ARKANET" ? gstOwnedBy : null;

type FirstPaymentSeller = {
  gstOwnedBy: string | null | undefined;
  profile: Parameters<typeof sellerSnapshot>[1];
  ownerName: string | null | undefined;
};

/** Stamped on a reservation once, when its first payment succeeds; V2 bookings also record their seller. A payment with no recorded seller stays LEGACY. */
export function invoiceFlowStamp(
  seller: FirstPaymentSeller,
  paidAt: Date,
  goLiveAt: Date | null = GST_V2_GO_LIVE_AT,
): { invoiceFlow: InvoiceFlow; sellerType: SellerType | null } & Partial<SellerSnapshot> {
  const sellerType = sellerTypeFor(seller.gstOwnedBy);
  if (!goLiveAt || !sellerType || paidAt.getTime() < goLiveAt.getTime()) return { invoiceFlow: "LEGACY", sellerType };
  return { invoiceFlow: "V2", sellerType, ...sellerSnapshot(sellerType, seller.profile, seller.ownerName) };
}

/** Reservations stamped before V2 existed have no flow and are LEGACY. */
export function isV2(reservation: { invoiceFlow?: InvoiceFlow | null } | null | undefined): boolean {
  return reservation?.invoiceFlow === "V2";
}
