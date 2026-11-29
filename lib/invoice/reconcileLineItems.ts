import type { InvoiceLineItem, InvoiceTaxBreakup } from "./pdfBlob";

const AMOUNT_FIELDS = ["taxableValue", "cgstAmount", "sgstAmount", "igstAmount"] as const;

const toPaise = (value: number | null | undefined) => Math.round((value ?? 0) * 100);

export function reconcileLineItems(items: InvoiceLineItem[], totals: InvoiceTaxBreakup): InvoiceLineItem[] {
  if (items.length === 0) return items;
  const reconciled = items.map((item) => ({ ...item }));
  const last = reconciled[reconciled.length - 1];
  for (const field of AMOUNT_FIELDS) {
    const linesPaise = reconciled.reduce((sum, item) => sum + toPaise(item[field]), 0);
    last[field] = (toPaise(last[field]) + toPaise(totals[field]) - linesPaise) / 100;
  }
  last.rate = last.taxableValue;
  return reconciled;
}
