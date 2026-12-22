"use client";

import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import MobileActionBar, { MOBILE_BAR_BUTTON } from "@/components/ui/MobileActionBar";
import Textarea from "@/components/ui/Textarea";
import { formatINR, formatStatus } from "@/lib/utils";
import { invoiceRecipientSchema } from "@/schemas/reservation";

import { openCashfreeCheckout } from "./cashfreeCheckout";

type PaymentLine = {
  name: string;
  detail: string;
  amount: number;
};

type Props = {
  title: string;
  subtitle: string;
  amount: number;
  paymentSessionId?: string | null;
  mode: "sandbox" | "production";
  status: string;
  lines: PaymentLine[];
  rejectUrl?: string;
  /** What the studio reported, shown before the customer pays for damage or says why they won't. */
  claim?: { note: string | null; proofUrl: string | null };
  /** Asked when this payment takes the booking to ₹50,000 and the invoice has no recipient address yet. */
  recipient?: { saveUrl: string; defaultName: string };
};

type RecipientErrors = { customerName?: string; customerAddress?: string };

export default function PostBookingPaymentClient({
  title,
  subtitle,
  amount,
  paymentSessionId,
  mode,
  status,
  lines,
  rejectUrl,
  claim,
  recipient,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const [reason, setReason] = useState("");
  const [customerName, setCustomerName] = useState(recipient?.defaultName ?? "");
  const [customerAddress, setCustomerAddress] = useState("");
  const [recipientErrors, setRecipientErrors] = useState<RecipientErrors>({});
  const canPay = status === "PENDING_PAYMENT" && Boolean(paymentSessionId || recipient);

  /** The payment session to open: the server only issues it once the invoice recipient is saved (Rule 46(e)). Null when the details are invalid. */
  async function sessionToPay(): Promise<string | null> {
    if (!recipient) return paymentSessionId ?? null;
    const parsed = invoiceRecipientSchema.safeParse({ customerName, customerAddress });
    if (!parsed.success) {
      const fields = z.flattenError(parsed.error).fieldErrors;
      setRecipientErrors({ customerName: fields.customerName?.[0], customerAddress: fields.customerAddress?.[0] });
      return null;
    }
    const response = await fetch(recipient.saveUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body?.success || !body.data?.paymentSessionId) throw new Error(body?.error || "Your details could not be saved");
    return body.data.paymentSessionId as string;
  }

  async function pay() {
    setLoading(true);
    try {
      const sessionId = await sessionToPay();
      if (!sessionId) {
        setLoading(false);
        return;
      }
      await openCashfreeCheckout({ paymentSessionId: sessionId, mode });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Payment could not be started");
      setLoading(false);
    }
  }

  async function reject() {
    if (!rejectUrl) return;
    setRejecting(true);
    try {
      const response = await fetch(rejectUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() || undefined }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body?.success) throw new Error(body?.error || "Unable to reject charge");
      toast.success("Charge rejected");
      window.location.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to reject charge");
      setRejecting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-var(--nav-h))] w-full max-w-2xl items-center px-6 py-8 md:px-4 md:py-10">
      <section className="w-full md:rounded-xl md:border md:border-border md:bg-card md:p-8">
        <div className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">{formatStatus(status)}</p>
          <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>

        <div className="mt-6 space-y-3 rounded-2xl border border-border bg-muted/40 p-4 md:rounded-lg">
          {lines.map((line, index) => (
            <div key={`${line.name}-${index}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 text-base md:text-sm">
              <div>
                <div className="font-medium text-foreground">{line.name}</div>
                <div className="text-muted-foreground">{line.detail}</div>
              </div>
              <div className="font-semibold text-foreground">{formatINR(line.amount)}</div>
            </div>
          ))}
          <div className="flex items-center justify-between border-t border-border pt-4">
            <span className="font-semibold text-foreground">Total</span>
            <span className="text-xl font-semibold text-foreground">{formatINR(amount)}</span>
          </div>
        </div>

        {claim?.note || claim?.proofUrl ? (
          <div className="mt-6 space-y-2">
            <h2 className="text-base font-semibold text-foreground">What the studio reported</h2>
            {claim.note ? <p className="text-base text-muted-foreground md:text-sm">{claim.note}</p> : null}
            {claim.proofUrl ? <Button variant="link" size="sm" href={claim.proofUrl} target="_blank" label="View the bill or quote" className="px-0" /> : null}
          </div>
        ) : null}

        {recipient && canPay ? (
          <div className="mt-6 space-y-4">
            <Input
              id="recipientName"
              label="Full name"
              required
              autoComplete="name"
              maxLength={100}
              placeholder="e.g. Priya Sharma"
              value={customerName}
              error={recipientErrors.customerName}
              onChange={(e) => { setCustomerName(e.target.value); setRecipientErrors((prev) => ({ ...prev, customerName: undefined })); }}
            />
            <Textarea
              id="recipientAddress"
              label="Full address"
              required
              autoComplete="street-address"
              maxLength={500}
              placeholder="House, street, area, city, PIN code"
              value={customerAddress}
              error={recipientErrors.customerAddress}
              onChange={(e) => { setCustomerAddress(e.target.value); setRecipientErrors((prev) => ({ ...prev, customerAddress: undefined })); }}
            />
          </div>
        ) : null}

        <MobileActionBar className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Button label={canPay ? "Pay now" : "Payment unavailable"} onClick={pay} loading={loading} disabled={!canPay || rejecting} className={`sm:flex-1 ${MOBILE_BAR_BUTTON}`} />
          {rejectUrl && status === "PENDING_PAYMENT" ? (
            <Button label="Reject" variant="outline" onClick={claim ? () => setDisputing(true) : reject} loading={rejecting} disabled={loading} className={`sm:flex-1 ${MOBILE_BAR_BUTTON}`} />
          ) : null}
        </MobileActionBar>
      </section>
      <Modal
        isOpen={disputing}
        onCloseAction={() => setDisputing(false)}
        onSubmitAction={reject}
        title="Reject this claim"
        actionLabel="Reject claim"
        primaryActionVariant="destructive"
        actionDisabled={reason.trim().length < 10}
        isLoading={rejecting}
        disabled={rejecting}
        customHeight="h-fit"
        body={
          <Textarea
            id="rejectReason"
            label="Why are you rejecting it?"
            required
            maxLength={450}
            placeholder="Tell ContCave what happened"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        }
      />
    </main>
  );
}
