import "server-only";

import { isV2DamagePayment } from "@/lib/invoice/damageReceipt";
import { InvoiceService } from "@/lib/invoice/service";
import { PaymentVoucherService } from "@/lib/payment-voucher/service";
import prisma from "@/lib/prismadb";
import { isInvoiceEligible } from "@/lib/reservation/status";

/** Emails the document of an applied extension or charge: its invoice once the booking is over, before that a receipt voucher. A V2 damage charge always gets its damage receipt (no GST). */
export async function sendPaymentDocument(txnId: string) {
  const txn = await prisma.transaction.findUnique({
    where: { id: txnId },
    select: { purpose: true, metadata: true, reservation: { select: { status: true, cancelledAt: true, invoiceFlow: true } } },
  });
  if (!txn?.reservation) throw new Error("Payment has no reservation");
  if (isV2DamagePayment(txn.reservation, txn)) await PaymentVoucherService.sendDamageReceiptForTransaction(txnId);
  else if (isInvoiceEligible(txn.reservation)) await InvoiceService.sendCustomerInvoice(txnId);
  else await PaymentVoucherService.sendReceiptForTransaction(txnId);
}
