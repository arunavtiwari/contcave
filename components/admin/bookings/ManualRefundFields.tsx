"use client";

import Input from "@/components/ui/Input";

export type ManualRefund = { mode: string; reference: string };

export const EMPTY_MANUAL_REFUND: ManualRefund = { mode: "", reference: "" };

export const manualRefundInvalid = (refund: ManualRefund) => refund.mode.trim().length < 2;

/** The manual refund as the admin actions take it. */
export const manualRefundInput = (refund: ManualRefund) => ({
    manualRefundMode: refund.mode.trim(),
    manualRefundReference: refund.reference.trim() || undefined,
});

/** An offline-paid booking is refunded outside Cashfree: staff record how the money went back and its reference. */
export default function ManualRefundFields({ idPrefix, value, onChange, disabled }: { idPrefix: string; value: ManualRefund; onChange: (value: ManualRefund) => void; disabled?: boolean }) {
    return (
        <>
            <Input
                id={`${idPrefix}-refund-mode`}
                label="How the refund was returned"
                placeholder="e.g. Bank transfer"
                maxLength={60}
                value={value.mode}
                onChange={(event) => onChange({ ...value, mode: event.target.value })}
                disabled={disabled}
            />
            <Input
                id={`${idPrefix}-refund-reference`}
                label="Reference (optional)"
                placeholder="e.g. UTR 4012 3456 7890"
                maxLength={120}
                value={value.reference}
                onChange={(event) => onChange({ ...value, reference: event.target.value })}
                disabled={disabled}
            />
        </>
    );
}
