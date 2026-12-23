import { GST_RATE } from "@/constants/gst";
import { roundMoney } from "@/lib/money";

import type { InvoiceTaxBreakup } from "./pdfBlob";

/** GST added on top of a taxable value. */
export function exclusiveTaxBreakup(value: number, intraState: boolean): InvoiceTaxBreakup {
  const taxableValue = roundMoney(value);
  const halfRate = intraState ? GST_RATE / 2 : 0;
  const igstRate = intraState ? 0 : GST_RATE;
  const half = roundMoney(taxableValue * halfRate);
  const igstAmount = roundMoney(taxableValue * igstRate);
  return { taxableValue, cgstRate: halfRate, cgstAmount: half, sgstRate: halfRate, sgstAmount: half, igstRate, igstAmount, totalTax: roundMoney(half * 2 + igstAmount) };
}
