import { UTGST_STATE_CODES } from "@/constants/gstStateCodes";

export type TaxHead = "CGST_SGST" | "CGST_UTGST" | "IGST";

/** Plan 7.1: intra-state supply (seller state = place of supply) is CGST + SGST, or CGST + UTGST in a UT without a legislature; anything else is IGST. */
export function taxHeadFor(sellerStateCode: string, placeOfSupplyStateCode: string): TaxHead {
  if (sellerStateCode !== placeOfSupplyStateCode) return "IGST";
  return UTGST_STATE_CODES.has(placeOfSupplyStateCode) ? "CGST_UTGST" : "CGST_SGST";
}

export function isIntraState(head: TaxHead) {
  return head !== "IGST";
}

type TaxAmounts = { cgstRate: number; cgstAmount: number; sgstRate: number; sgstAmount: number; igstRate: number; igstAmount: number };

export type TaxSplitPart = { label: "CGST" | "SGST" | "UTGST" | "IGST"; percent: number; amount: number };

const percentOf = (rate: number) => Math.round(rate * 1000) / 10;

/** The parts printed under the GST line: CGST + SGST, CGST + UTGST, or IGST. */
export function taxSplit(tax: TaxAmounts, head: TaxHead): TaxSplitPart[] {
  if (head === "IGST") return [{ label: "IGST", percent: percentOf(tax.igstRate), amount: tax.igstAmount }];
  return [
    { label: "CGST", percent: percentOf(tax.cgstRate), amount: tax.cgstAmount },
    { label: head === "CGST_UTGST" ? "UTGST" : "SGST", percent: percentOf(tax.sgstRate), amount: tax.sgstAmount },
  ];
}
