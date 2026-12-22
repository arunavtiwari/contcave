import type { AdminBookingPayment } from "@/app/actions/adminBookingActions";
import { documentStatusVariant } from "@/components/admin/bookings/bookingDetailFormat";
import { CompactPill, PdfActions } from "@/components/admin/bookings/shared";
import Tooltip from "@/components/ui/Tooltip";
import { formatINR, formatISTDateTime, formatStatus } from "@/lib/utils";

export default function PaymentCard({ payment }: { payment: AdminBookingPayment }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-foreground">{payment.label}</span>
        <span className="text-sm font-semibold text-foreground">{formatINR(payment.amount)}</span>
      </div>
      <div className="mt-1 wrap-break-word text-xs text-muted-foreground">
        {[formatISTDateTime(payment.createdAt), payment.paymentMethod, payment.cfTxnRef].filter(Boolean).join(" | ")}
      </div>
      <div className="mt-2 space-y-2">
        {payment.invoices.length > 0 ? payment.invoices.map((invoice) => (
          <div key={invoice.id} className="flex flex-wrap items-center gap-2">
            <Tooltip content={invoice.label}>
              <span className="font-mono text-xs">{invoice.invoiceNumber}</span>
            </Tooltip>
            <CompactPill label={formatStatus(invoice.status)} variant={documentStatusVariant(invoice.status)} />
            {invoice.url ? (
              <div className="flex gap-2">
                <PdfActions href={invoice.url} label={invoice.label.toLowerCase()} size="sm" />
              </div>
            ) : null}
          </div>
        )) : (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            Customer invoice <CompactPill label="Pending" variant="warning" />
          </div>
        )}
      </div>
    </div>
  );
}
