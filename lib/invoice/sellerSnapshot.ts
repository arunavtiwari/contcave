import type { SellerType } from "@prisma/client";

import { ARKANET_VENTURES_GST } from "@/constants/gst";

export function normalizeGstin(value: string | null | undefined) {
  return value?.trim().toUpperCase().replace(/\s+/g, "") || "";
}

export type SellerSnapshot = {
  sellerGstin: string;
  sellerLegalName: string;
  sellerStateCode: string;
  sellerAddress: string | null;
};

type OwnerSellerProfile = { companyName: string | null; companyAddress: string | null; gstin: string | null } | null;

/** Plan section 2: the seller is fixed at the booking's first payment, so its tax identity is copied onto the booking then. */
export function sellerSnapshot(sellerType: SellerType, profile: OwnerSellerProfile, ownerName: string | null | undefined): SellerSnapshot {
  if (sellerType === "ARKANET") {
    return {
      sellerGstin: ARKANET_VENTURES_GST.gstin,
      sellerLegalName: ARKANET_VENTURES_GST.companyName,
      sellerStateCode: ARKANET_VENTURES_GST.stateCode,
      sellerAddress: ARKANET_VENTURES_GST.address,
    };
  }
  const gstin = normalizeGstin(profile?.gstin);
  return {
    sellerGstin: gstin,
    sellerLegalName: profile?.companyName?.trim() || ownerName?.trim() || "Studio partner",
    sellerStateCode: gstin.slice(0, 2),
    sellerAddress: profile?.companyAddress?.trim() || null,
  };
}

type SnapshotFields = { [K in keyof SellerSnapshot]?: SellerSnapshot[K] | null };

/** The seller recorded on a V2 booking; documents never fall back to the owner's current profile. */
export function recordedSeller(reservation: SnapshotFields & { sellerType?: SellerType | null }) {
  const { sellerType, sellerGstin, sellerLegalName, sellerStateCode } = reservation;
  if (!sellerType || !sellerGstin || !sellerLegalName || !sellerStateCode) throw new Error("V2 booking has no recorded seller");
  return { type: sellerType, gstin: sellerGstin, legalName: sellerLegalName, stateCode: sellerStateCode, address: reservation.sellerAddress ?? null };
}
