import type { AdminBookingDetail } from "@/app/actions/adminBookingActions";
import { documentStatusVariant } from "@/components/admin/bookings/bookingDetailFormat";
import { CompactPill, MutedDash, PdfActions } from "@/components/admin/bookings/shared";
import { DetailSection } from "@/components/ui/DetailList";
import { documentTypeLabel } from "@/lib/admin/documentLabels";
import { formatINR, formatISTDateTime, formatStatus } from "@/lib/utils";

export default function BookingVouchers({ detail }: { detail: AdminBookingDetail }) {
  return (
    <DetailSection title="Receipts & refund vouchers">
      {detail.vouchers.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 font-medium text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Voucher #</th>
                <th className="px-3 py-2">Document type</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="px-3 py-2 text-center">Status</th>
                <th className="px-3 py-2">Issued</th>
                <th className="px-3 py-2 text-right">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {detail.vouchers.map((voucher) => (
                <tr key={voucher.id} className="hover:bg-muted/20">
                  <td className="px-3 py-2 font-mono text-foreground">{voucher.voucherNumber}</td>
                  <td className="px-3 py-2">{documentTypeLabel(voucher.voucherType)}</td>
                  <td className="px-3 py-2 text-right font-medium text-foreground">{formatINR(voucher.amount)}</td>
                  <td className="px-3 py-2 text-center">
                    <CompactPill label={formatStatus(voucher.status)} variant={documentStatusVariant(voucher.status)} />
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {voucher.issuedAt ? formatISTDateTime(voucher.issuedAt) : "—"}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {voucher.voucherUrl ? (
                      <div className="flex justify-end gap-2">
                        <PdfActions href={voucher.voucherUrl} label="voucher" size="sm" />
                      </div>
                    ) : (
                      <MutedDash />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="py-2 text-sm text-muted-foreground">No receipt vouchers or refunds issued for this booking.</div>
      )}
    </DetailSection>
  );
}
