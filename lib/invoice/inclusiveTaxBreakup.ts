import { GST_RATE } from "@/constants/gst";

import type { InvoiceTaxBreakup } from "./pdfBlob";

const toPaise = (value: number) => Math.round((value + Number.EPSILON) * 100);

export function inclusiveTaxBreakup(totalInclGst: number, intraState: boolean): InvoiceTaxBreakup {
  const totalPaise = toPaise(totalInclGst);
  const halfRate = GST_RATE / 2;
  const cgstPaise = intraState ? Math.round((totalPaise * halfRate) / (1 + GST_RATE)) : 0;
  const igstPaise = intraState ? 0 : Math.round((totalPaise * GST_RATE) / (1 + GST_RATE));
  const taxPaise = cgstPaise * 2 + igstPaise;
  return {
    taxableValue: (totalPaise - taxPaise) / 100,
    cgstRate: intraState ? halfRate : 0,
    cgstAmount: cgstPaise / 100,
    sgstRate: intraState ? halfRate : 0,
    sgstAmount: cgstPaise / 100,
    igstRate: intraState ? 0 : GST_RATE,
    igstAmount: igstPaise / 100,
    totalTax: taxPaise / 100,
  };
}
