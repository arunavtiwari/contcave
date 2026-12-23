import "server-only";

import type { SellerType } from "@prisma/client";

import { ARKANET_VENTURES_GST } from "@/constants/gst";
import { gstStateLabel, isValidGstStateCode } from "@/constants/gstStateCodes";

import { GSTIN_PROBLEM_MESSAGES, type GstinProblem, gstinProblem, legacyGstinProblem, normalizeGstin } from "./gstin";
import { inclusiveTaxBreakup } from "./inclusiveTaxBreakup";
import type { GstDocumentFields, InvoiceParty, InvoiceTaxBreakup } from "./pdfBlob";
import { CONTCAVE_SELLER_SERIES, type SellerSeries, sellerSeriesForGstin } from "./sellerSeries";
import { recordedSeller } from "./sellerSnapshot";
import { isIntraState, type TaxHead, taxHeadFor } from "./taxHead";

function assertGstin(problem: GstinProblem | null, value: string | null | undefined, label: string) {
  if (problem) throw new Error(`${label} ${GSTIN_PROBLEM_MESSAGES[problem]}`);
  return normalizeGstin(value);
}

/** The normalised GSTIN, or an error naming whose GSTIN fails the format, state code or checksum check. */
export const assertValidGstin = (value: string | null | undefined, label: string) => assertGstin(gstinProblem(value), value, label);

/** Legacy documents keep their pre-V2 check (format and state code, no checksum), so stored GSTINs they always accepted still issue. */
export const assertLegacyGstin = (value: string | null | undefined, label: string) => assertGstin(legacyGstinProblem(value), value, label);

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

/** ContCave selling in its own name: its V2 documents to owners (commission invoices and credit notes). */
export function contcaveDocumentSeller(): DocumentSeller {
  return {
    ...CONTCAVE_SELLER_SERIES,
    type: "ARKANET",
    gstin: ARKANET_VENTURES_GST.gstin,
    legalName: ARKANET_VENTURES_GST.companyName,
    stateCode: ARKANET_VENTURES_GST.stateCode,
    party: getArkanetParty(),
  };
}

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
    return { ...contcaveDocumentSeller(), gstin, legalName: seller.legalName, stateCode: seller.stateCode };
  }
  return await studioDocumentSeller({ ...seller, gstin }, owner, studioAddress);
}

/** A GST studio selling in its own legal name and GSTIN. */
export async function studioDocumentSeller(
  seller: { gstin: string; legalName: string; stateCode: string; address: string | null },
  owner: StudioContact,
  studioAddress: string,
): Promise<DocumentSeller> {
  return {
    ...(await sellerSeriesForGstin(seller.gstin)),
    type: "STUDIO",
    gstin: seller.gstin,
    legalName: seller.legalName,
    stateCode: seller.stateCode,
    party: {
      name: seller.legalName,
      legalName: seller.legalName,
      address: seller.address || studioAddress,
      phone: owner.phone,
      email: owner.email,
      gstin: seller.gstin,
    },
  };
}

/** Printed on every customer document issued in a GST studio's name. */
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
    /** None when the studio has no GST registration (reverse charge). */
    sellerGstin: string | null;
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
