"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { adminRefundBookingAction, getAdminRefundQuoteAction } from "@/app/actions/adminBookingActions";
import CreditNoteLimitAlert from "@/components/admin/bookings/CreditNoteLimitAlert";
import ManualRefundFields, { EMPTY_MANUAL_REFUND, manualRefundInput, manualRefundInvalid } from "@/components/admin/bookings/ManualRefundFields";
import Modal from "@/components/modals/Modal";
import Input from "@/components/ui/Input";
import Skeleton from "@/components/ui/Skeleton";
import Textarea from "@/components/ui/Textarea";
import { formatINR } from "@/lib/utils";

const LOAD_ERROR = "Couldn't load what can be refunded";

type Props = { reservationId: string; onClose: () => void; onRefunded: () => void };

/** A goodwill refund from a booking: a refund voucher before the booking is invoiced, a credit note after. */
export default function RefundBookingModal({ reservationId, onClose, onRefunded }: Props) {
  const [quote, setQuote] = useState<{ refundable: number; manualRefund: boolean; creditNotePastLimit: boolean; blockedReason: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [manualRefund, setManualRefund] = useState(EMPTY_MANUAL_REFUND);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    getAdminRefundQuoteAction({ reservationId }).then((res) => {
      if (!active) return;
      if (res.success && res.data) setQuote(res.data);
      else setError(res.error || LOAD_ERROR);
    }).catch(() => {
      if (active) setError(LOAD_ERROR);
    });
    return () => { active = false; };
  }, [reservationId]);

  const value = Number(amount || 0);
  const blocked = error || quote?.blockedReason;
  const needsManualRefund = Boolean(quote?.manualRefund);
  const invalid = !quote || !Number.isFinite(value) || value <= 0 || value > quote.refundable || reason.trim().length < 5 || (needsManualRefund && manualRefundInvalid(manualRefund));

  const submit = () => startTransition(async () => {
    const res = await adminRefundBookingAction({
      reservationId,
      amount: value,
      reason: reason.trim(),
      idempotencyKey,
      ...(needsManualRefund ? manualRefundInput(manualRefund) : {}),
    });
    if (!res.success || !res.data) {
      toast.error(res.error || "Couldn't issue the refund");
      return;
    }
    toast.success(res.data.pending > 0
      ? "Refund sent. Its document is issued once the bank confirms it"
      : res.data.creditNotes > 0 ? "Refund issued with a credit note" : "Refund issued with a refund voucher");
    onRefunded();
  });

  return (
    <Modal
      isOpen
      nestedModal
      onCloseAction={onClose}
      onSubmitAction={submit}
      title="Issue refund"
      actionLabel="Refund customer"
      primaryActionVariant="destructive"
      secondaryActionLabel="Cancel"
      secondaryActionAction={onClose}
      disabled={isPending}
      isLoading={isPending}
      actionDisabled={Boolean(blocked) || invalid}
      customWidth="md:w-[480px]"
      customHeight="h-fit"
      body={
        blocked ? (
          <p className="text-base text-foreground">{blocked}</p>
        ) : !quote ? (
          <div className="flex flex-col gap-3" aria-label="Loading what can be refunded">
            <Skeleton className="h-5 w-full rounded" />
            <Skeleton className="h-10 w-full rounded" />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="text-base text-foreground">
              The refund comes from the newest payment first. Payments already invoiced get a credit note, the rest a refund voucher.
            </p>
            {quote.creditNotePastLimit && <CreditNoteLimitAlert />}
            <Input
              id="refund-amount"
              label="Refund amount, GST included"
              description={`Up to ${formatINR(quote.refundable)}`}
              type="number"
              inputMode="decimal"
              placeholder="e.g. 500.00"
              min={0}
              max={quote.refundable}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              disabled={isPending}
            />
            <Textarea
              id="refund-reason"
              label="Reason"
              placeholder="For example, the air conditioning failed during the shoot"
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={isPending}
            />
            {needsManualRefund && <ManualRefundFields idPrefix="refund" value={manualRefund} onChange={setManualRefund} disabled={isPending} />}
          </div>
        )
      }
    />
  );
}
