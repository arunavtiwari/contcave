"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import CreditNoteLimitAlert from "@/components/admin/bookings/CreditNoteLimitAlert";
import ManualRefundFields, { EMPTY_MANUAL_REFUND, manualRefundInput, manualRefundInvalid } from "@/components/admin/bookings/ManualRefundFields";
import Modal from "@/components/modals/Modal";
import { DetailItem } from "@/components/ui/DetailList";
import Input from "@/components/ui/Input";
import Skeleton from "@/components/ui/Skeleton";
import Textarea from "@/components/ui/Textarea";
import type { ActionResponse } from "@/lib/actions-utils";
import type { CancellationQuote } from "@/lib/reservation/cancellation";
import { cn, formatINR } from "@/lib/utils";

/** What staff add to a cancellation: a misrepresentation's rebooking cost, and for an offline payment how the refund was returned. */
type CancelDetails = { recoveryAmount?: number; recoveryReason?: string; manualRefundMode?: string; manualRefundReference?: string };

type Props = {
  onClose: () => void;
  onCancelled: () => void;
  loadQuote: () => Promise<ActionResponse<CancellationQuote>>;
  confirm: (details: CancelDetails) => Promise<ActionResponse<unknown>>;
  nested?: boolean;
};

const QUOTE_ERROR = "Couldn't load the refund for this booking";

function policyLine(quote: CancellationQuote) {
  const refunded = quote.cancellationFee > 0 ? "the full amount less the cancellation fee is refunded" : "the full amount is refunded";
  if (quote.pendingApproval) return "The studio hasn't approved this request yet, so the full amount is refunded.";
  if (quote.kind === "STUDIO") return "The customer gets a full refund and the studio isn't paid for this booking.";
  if (quote.kind === "MISREPRESENTATION") return "The customer gets a full refund, the studio isn't paid, and any rebooking cost below is recovered from the studio's next payouts.";
  if (quote.freeWindow) return `Cancelled within 24 hours of booking and at least 48 hours before the start, so ${refunded}.`;
  if (quote.refundPercent === 100) return `Cancelled 72 hours or more before the start, so ${refunded}.`;
  if (quote.refundPercent > 0) return "Cancelled 24 to 72 hours before the start, so half is refunded.";
  return "Cancelled less than 24 hours before the start, so nothing is refunded.";
}

/** Confirms a booking cancellation after showing exactly what is refunded. Used by customers, studios and ContCave staff. */
export default function CancelBookingModal({ onClose, onCancelled, loadQuote, confirm, nested }: Props) {
  const [quote, setQuote] = useState<CancellationQuote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recoveryAmount, setRecoveryAmount] = useState("");
  const [recoveryReason, setRecoveryReason] = useState("");
  const [manualRefund, setManualRefund] = useState(EMPTY_MANUAL_REFUND);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    loadQuote()
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) setQuote(res.data);
        else setError(res.error || QUOTE_ERROR);
      })
      .catch(() => {
        if (active) setError(QUOTE_ERROR);
      });
    return () => { active = false; };
  }, [loadQuote]);

  const recovery = Number(recoveryAmount || 0);
  const isMisrepresentation = quote?.kind === "MISREPRESENTATION";
  const recoveryInvalid = isMisrepresentation && (recovery < 0 || recovery > quote.bookingValue || (recovery > 0 && recoveryReason.trim().length < 5));
  const needsManualRefund = Boolean(quote?.manualRefund && quote.refund > 0);
  const refundDetailsInvalid = needsManualRefund && manualRefundInvalid(manualRefund);
  const blocked = error || quote?.blockedReason;

  const submit = () => startTransition(async () => {
    const res = await confirm({
      ...(isMisrepresentation && recovery > 0 ? { recoveryAmount: recovery, recoveryReason: recoveryReason.trim() } : {}),
      ...(needsManualRefund ? manualRefundInput(manualRefund) : {}),
    }).catch(() => null);
    if (!res?.success) {
      toast.error(res?.error || "Couldn't cancel the booking");
      return;
    }
    toast.success("Booking cancelled");
    onCancelled();
  });

  return (
    <Modal
      isOpen
      nestedModal={nested}
      onCloseAction={onClose}
      onSubmitAction={submit}
      title={quote?.pendingApproval ? "Cancel request" : "Cancel booking"}
      actionLabel={quote?.pendingApproval ? "Cancel request" : "Cancel booking"}
      primaryActionVariant="destructive"
      secondaryActionLabel="Keep booking"
      secondaryActionAction={onClose}
      disabled={isPending}
      isLoading={isPending}
      actionDisabled={!quote || Boolean(blocked) || recoveryInvalid || refundDetailsInvalid}
      customWidth="md:w-[480px]"
      customHeight="h-fit"
      testId="cancel-booking"
      body={
        blocked ? (
          <p className="text-base text-foreground">{blocked}</p>
        ) : !quote ? (
          <div className="flex flex-col gap-3" aria-label="Loading the refund">
            <Skeleton className="h-5 w-full rounded" />
            <div className="grid grid-cols-2 gap-3">
              <Skeleton className="h-10 rounded" />
              <Skeleton className="h-10 rounded" />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="text-base text-foreground">{policyLine(quote)}</p>
            <div className={cn("grid items-end gap-3 rounded-xl border border-border p-4", quote.cancellationFee > 0 ? "grid-cols-3" : "grid-cols-2")}>
              <DetailItem label="Paid" value={formatINR(quote.paid)} />
              {quote.cancellationFee > 0 && <DetailItem label="Cancellation fee" value={formatINR(quote.cancellationFee)} />}
              <DetailItem label="Refund" value={<span className="font-semibold">{formatINR(quote.refund)}</span>} />
            </div>
            {quote.creditNotePastLimit && <CreditNoteLimitAlert />}
            {isMisrepresentation && (
              <>
                <Input
                  id="cancel-recovery-amount"
                  label="Rebooking cost to recover"
                  description={`Up to the booking value of ${formatINR(quote.bookingValue)}`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={quote.bookingValue}
                  placeholder="e.g. 1500"
                  value={recoveryAmount}
                  onChange={(event) => setRecoveryAmount(event.target.value)}
                  disabled={isPending}
                />
                {recovery > 0 && (
                  <Textarea
                    id="cancel-recovery-reason"
                    label="What the rebooking cost covers"
                    rows={3}
                    maxLength={500}
                    placeholder="e.g. Rebooked the customer at a nearby studio for the same slot"
                    value={recoveryReason}
                    onChange={(event) => setRecoveryReason(event.target.value)}
                    disabled={isPending}
                  />
                )}
              </>
            )}
            {needsManualRefund && (
              <ManualRefundFields idPrefix="cancel" value={manualRefund} onChange={setManualRefund} disabled={isPending} />
            )}
          </div>
        )
      }
    />
  );
}
