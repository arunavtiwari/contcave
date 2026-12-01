import "server-only";

import type { SellerType } from "@prisma/client";

import { ARKANET_VENTURES_GST } from "@/constants/gst";
import { gstStateLabel, isValidGstStateCode } from "@/constants/gstStateCodes";

import { inclusiveTaxBreakup } from "./inclusiveTaxBreakup";
import type { GstDocumentFields, InvoiceParty, InvoiceTaxBreakup } from "./pdfBlob";
import { CONTCAVE_SELLER_SERIES, type SellerSeries, sellerSeriesForGstin } from "./sellerSeries";
import { normalizeGstin, recordedSeller } from "./sellerSnapshot";
import { isIntraState, type TaxHead, taxHeadFor } from "./taxHead";

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function assertValidGstin(value: string | null | undefined, label: string) {
  const gstin = normalizeGstin(value);
  if (!GSTIN_PATTERN.test(gstin)) throw new Error(`${label} GSTIN is missing or malformed`);
  if (!isValidGstStateCode(gstin.slice(0, 2))) throw new Error(`${label} GSTIN has an invalid state code`);
  return gstin;
}

export function assertPropertyStateCode(value: string | null | undefined) {
  const code = value?.trim();
  if (!code || !isValidGstStateCode(code)) {
    throw new Error("Listing property GST state code is missing or invalid; backfill it before invoice generation");
  }
  return code;
}

export function getArkanetParty(): InvoiceParty {
  return {
    name: "ContCave",
    legalName: ARKANET_VENTURES_GST.companyName,
    address: ARKANET_VENTURES_GST.address,
    phone: "7800000930",
    email: "info@contcave.com",
    gstin: ARKANET_VENTURES_GST.gstin,
    label: "By Arkanet Ventures LLP",
  };
}

export type DocumentSeller = SellerSeries & {
  type: SellerType;
  gstin: string;
  legalName: string;
  stateCode: string;
  party: InvoiceParty;
};

type StudioContact = { phone: string | null; email: string | null };

/** The seller printed on a V2 customer document, from the booking's first-payment snapshot: the GST studio in its own legal name and GSTIN, else ContCave. */
export async function resolveDocumentSeller(
  reservation: Parameters<typeof recordedSeller>[0],
  owner: StudioContact,
  studioAddress: string,
): Promise<DocumentSeller> {
  const seller = recordedSeller(reservation);
  const gstin = assertValidGstin(seller.gstin, seller.type === "STUDIO" ? "Studio" : "ContCave");
  if (seller.type === "ARKANET") {
    return { ...CONTCAVE_SELLER_SERIES, type: seller.type, gstin, legalName: seller.legalName, stateCode: seller.stateCode, party: getArkanetParty() };
  }
  return {
    ...(await sellerSeriesForGstin(gstin)),
    type: seller.type,
    gstin,
    legalName: seller.legalName,
    stateCode: seller.stateCode,
    party: {
      name: seller.legalName,
      legalName: seller.legalName,
      address: seller.address || studioAddress,
      phone: owner.phone,
      email: owner.email,
      gstin,
    },
  };
}

/** Plan 7.3, printed on every customer document issued in a GST studio's name. */
export function supplierStatement(seller: DocumentSeller) {
  if (seller.type !== "STUDIO") return [];
  return [
    `This service is supplied by ${seller.legalName}, GSTIN ${seller.gstin}. ContCave is an online marketplace that facilitated this booking and issued this document on the supplier's behalf as its authorised representative. Input tax credit on this invoice is available only through the supplier's GST returns; ContCave is not the supplier.`,
  ];
}

export type GstDocumentContext = {
  taxHead: TaxHead;
  pdf: GstDocumentFields;
  stored: {
    sellerGstin: string;
    sellerLegalName: string;
    sellerStateCode: string;
    placeOfSupplyStateCode: string;
    reverseCharge: boolean;
  };
};

/** Fields every V2 customer document prints and stores: seller, place of supply (the studio's state), tax head and reverse charge. */
export function gstDocumentContext(seller: DocumentSeller, placeOfSupplyStateCode: string): GstDocumentContext {
  const taxHead = taxHeadFor(seller.stateCode, placeOfSupplyStateCode);
  return {
    taxHead,
    pdf: {
      taxHead,
      placeOfSupply: gstStateLabel(placeOfSupplyStateCode),
      reverseCharge: false,
      issuedOnBehalfOf: seller.type === "STUDIO" ? seller.legalName : null,
    },
    stored: {
      sellerGstin: seller.gstin,
      sellerLegalName: seller.legalName,
      sellerStateCode: seller.stateCode,
      placeOfSupplyStateCode,
      reverseCharge: false,
    },
  };
}

export function inclusiveTaxFor(amount: number, taxHead: TaxHead): InvoiceTaxBreakup {
  return inclusiveTaxBreakup(amount, isIntraState(taxHead));
}
