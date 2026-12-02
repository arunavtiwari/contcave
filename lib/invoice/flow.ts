import type { InvoiceFlow, SellerType } from "@prisma/client";

import { type GstinProblem, gstinProblem } from "./gstin";
import { type SellerSnapshot, sellerSnapshot } from "./sellerSnapshot";

const sellerTypeFor = (gstOwnedBy: string | null | undefined): SellerType | null =>
  gstOwnedBy === "STUDIO" || gstOwnedBy === "ARKANET" ? gstOwnedBy : null;

type FirstPaymentSeller = {
  gstOwnedBy: string | null | undefined;
  profile: Parameters<typeof sellerSnapshot>[1];
  ownerName: string | null | undefined;
};

/**
 * Why a first payment can't be stamped V2 with its GST studio as the seller: the studio's GSTIN fails the format,
 * state code or checksum check. Null when nothing blocks the stamp.
 */
export function v2SellerGstinProblem(seller: FirstPaymentSeller): GstinProblem | null {
  if (sellerTypeFor(seller.gstOwnedBy) !== "STUDIO") return null;
  return gstinProblem(seller.profile?.gstin);
}

/**
 * Stamped on a reservation once, when its first payment succeeds; every new booking follows V2 and records its seller.
 * A payment with no recorded seller stays LEGACY. So does a GST studio whose GSTIN is invalid (`v2SellerGstinProblem`):
 * its documents are never moved to ContCave's name; the legacy flow keeps its pre-V2 check (format and state code), so a
 * bad format fails into the invoice failure list until the GSTIN is fixed while a checksum-only miss issues as legacy
 * bookings always did.
 */
export function invoiceFlowStamp(seller: FirstPaymentSeller): { invoiceFlow: InvoiceFlow; sellerType: SellerType | null } & Partial<SellerSnapshot> {
  const sellerType = sellerTypeFor(seller.gstOwnedBy);
  if (!sellerType || v2SellerGstinProblem(seller)) return { invoiceFlow: "LEGACY", sellerType };
  return { invoiceFlow: "V2", sellerType, ...sellerSnapshot(sellerType, seller.profile, seller.ownerName) };
}

/** Reservations stamped before V2 existed have no flow and are LEGACY. */
export function isV2(reservation: { invoiceFlow?: InvoiceFlow | null } | null | undefined): boolean {
  return reservation?.invoiceFlow === "V2";
}
