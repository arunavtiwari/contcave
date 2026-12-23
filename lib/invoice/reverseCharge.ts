import { ARKANET_VENTURES_GST } from "@/constants/gst";
import { gstStateLabel } from "@/constants/gstStateCodes";
import type { OwnerGstProfile } from "@/lib/payment-details";

import type { GstDocumentContext } from "./gstDocument";
import type { InvoiceParty } from "./pdfBlob";
import { taxHeadFor } from "./taxHead";

/** ContCave's GSTIN in each state it issues self-invoices and payment vouchers for; a studio in any other state gets neither. */
const CONTCAVE_GSTIN_BY_STATE: Record<string, string> = { [ARKANET_VENTURES_GST.stateCode]: ARKANET_VENTURES_GST.gstin };

export const REVERSE_CHARGE_STATE_CODES = Object.keys(CONTCAVE_GSTIN_BY_STATE);

export const contcaveGstinIn = (stateCode: string): string | null => CONTCAVE_GSTIN_BY_STATE[stateCode] ?? null;

type StudioOwner = { name: string | null; email: string | null; phone: string | null; location: string | null };

/** A studio without GST as the supplier on ContCave's reverse-charge documents. */
export function unregisteredSupplier(owner: StudioOwner, profile: OwnerGstProfile | null, studioAddress: string): InvoiceParty {
  const name = profile?.companyName || owner.name || "Studio owner";
  return { name, legalName: name, address: profile?.companyAddress || owner.location || studioAddress, email: owner.email, phone: owner.phone };
}

/** As `gstDocumentContext`, for a studio's share ContCave buys: supplied and taxed in the studio's own state, ContCave paying the GST. */
export function reverseChargeContext(supplier: InvoiceParty, stateCode: string): GstDocumentContext {
  const taxHead = taxHeadFor(stateCode, stateCode);
  return {
    taxHead,
    pdf: { taxHead, placeOfSupply: gstStateLabel(stateCode), reverseCharge: true, issuedOnBehalfOf: null },
    stored: { sellerGstin: null, sellerLegalName: supplier.name, sellerStateCode: stateCode, placeOfSupplyStateCode: stateCode, reverseCharge: true },
  };
}
