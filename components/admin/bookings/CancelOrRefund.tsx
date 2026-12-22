import { useCallback, useState } from "react";

import { type AdminBookingDetail, adminCancelBookingAction, getAdminCancellationQuoteAction } from "@/app/actions/adminBookingActions";
import RefundBookingModal from "@/components/admin/bookings/RefundBookingModal";
import CancelBookingModal from "@/components/modals/CancelBookingModal";
import Button from "@/components/ui/Button";
import { DetailItem, DetailSection } from "@/components/ui/DetailList";
import type { CancellationKind } from "@/lib/reservation/cancellationPolicy";
import { formatINR } from "@/lib/utils";

const CANCEL_LABELS: Record<CancellationKind, string> = {
  CUSTOMER: "Customer cancelled",
  STUDIO: "Studio cancelled",
  MISREPRESENTATION: "Misrepresented or inaccessible",
};

/** ContCave's cancellations and goodwill refunds for a V2 booking (plan section 4). */
export default function CancelOrRefund({ reservationId, detail, onChanged }: { reservationId: string; detail: AdminBookingDetail; onChanged: () => void }) {
  const [cancelKind, setCancelKind] = useState<CancellationKind | null>(null);
  const [isRefundOpen, setRefundOpen] = useState(false);
  const loadQuote = useCallback(
    () => getAdminCancellationQuoteAction({ reservationId, kind: cancelKind ?? "CUSTOMER" }),
    [reservationId, cancelKind],
  );
  if (detail.cancellationKinds.length === 0 && !detail.canRefund && !detail.recovery && !detail.refundAmount) return null;

  return (
    <DetailSection title="Cancellation and refunds">
      <div className="grid gap-3 sm:grid-cols-2">
        <DetailItem label="Refunded" value={detail.refundAmount ? formatINR(detail.refundAmount) : null} />
        <DetailItem
          label="Recovery from the studio"
          value={detail.recovery ? `${formatINR(detail.recovery.amount)} (${formatINR(detail.recovery.recoveredAmount)} recovered)` : null}
        />
      </div>
      {(detail.cancellationKinds.length > 0 || detail.canRefund) && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {detail.canRefund && <Button label="Issue refund" outline fit size="sm" onClick={() => setRefundOpen(true)} />}
          {detail.cancellationKinds.map((kind) => (
            <Button key={kind} label={CANCEL_LABELS[kind]} variant="destructive" outline fit size="sm" onClick={() => setCancelKind(kind)} />
          ))}
        </div>
      )}
      {cancelKind && (
        <CancelBookingModal
          nested
          loadQuote={loadQuote}
          confirm={(recovery) => adminCancelBookingAction({ reservationId, kind: cancelKind, ...recovery })}
          onClose={() => setCancelKind(null)}
          onCancelled={() => { setCancelKind(null); onChanged(); }}
        />
      )}
      {isRefundOpen && (
        <RefundBookingModal reservationId={reservationId} onClose={() => setRefundOpen(false)} onRefunded={() => { setRefundOpen(false); onChanged(); }} />
      )}
    </DetailSection>
  );
}
