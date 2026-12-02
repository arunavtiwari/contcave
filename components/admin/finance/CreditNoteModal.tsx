"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FiAlertTriangle, FiInfo, FiSearch } from "react-icons/fi";
import { toast } from "sonner";

import { getCreditNoteTargetsAction, issueManualCreditNoteAction, previewManualCreditNoteAction } from "@/app/actions/adminFinanceActions";
import ManualRefundFields, { EMPTY_MANUAL_REFUND, manualRefundInput, manualRefundInvalid } from "@/components/admin/bookings/ManualRefundFields";
import Modal from "@/components/modals/Modal";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import { DetailItem, DetailSection } from "@/components/ui/DetailList";
import Input from "@/components/ui/Input";
import RadioGroup from "@/components/ui/RadioGroup";
import Select, { type SelectOption } from "@/components/ui/Select";
import Switch from "@/components/ui/Switch";
import Textarea from "@/components/ui/Textarea";
import type { CreditNotePreview, CreditNoteTarget } from "@/lib/admin/manualCreditNote";
import { CREDIT_NOTE_REASONS, type CreditNoteReason, type ManualCreditNoteInput } from "@/lib/admin/manualCreditNoteForm";
import { roundMoney } from "@/lib/money";
import { formatINR, formatISTDate } from "@/lib/utils";

type Targets = { bookingId: string; customer: string; studio: string; invoices: CreditNoteTarget[] };

const REASON_OPTIONS: SelectOption[] = Object.entries(CREDIT_NOTE_REASONS).map(([value, label]) => ({ value, label }));

const amount = (value: number) => <span className="tabular-nums">{formatINR(value)}</span>;

function PreviewDetails({ preview, manualRefund }: { preview: CreditNotePreview; manualRefund: string | null }) {
    return (
        <div className="flex flex-col gap-4">
            <DetailSection title={`Against ${preview.invoiceNumber}`}>
                <DetailItem label="Seller" value={preview.seller} />
                <DetailItem label="Place of supply" value={preview.placeOfSupply} />
                <DetailItem label="Taxable value" value={amount(preview.taxableValue)} />
                {preview.igst > 0 ? <DetailItem label="IGST" value={amount(preview.igst)} /> : null}
                {preview.cgst > 0 ? <DetailItem label="CGST" value={amount(preview.cgst)} /> : null}
                {preview.sgst > 0 ? <DetailItem label={preview.sgstLabel} value={amount(preview.sgst)} /> : null}
                <DetailItem label="Credit note total" value={<strong>{amount(preview.total)}</strong>} />
                <DetailItem label="Left to credit afterwards" value={amount(preview.remainingAfter)} />
                <DetailItem label="Refund to customer" value={preview.refund ? amount(preview.total) : "No"} />
                {manualRefund ? <DetailItem label="Returned by" value={manualRefund} /> : null}
            </DetailSection>
            {preview.financial ? (
                <Alert variant="warning">
                    <FiAlertTriangle aria-hidden="true" />
                    <AlertTitle>Financial credit note</AlertTitle>
                    <AlertDescription>The GST time limit for this invoice has passed, so the credit note carries no GST.</AlertDescription>
                </Alert>
            ) : null}
            {preview.businessCustomer ? (
                <Alert variant="info">
                    <FiInfo aria-hidden="true" />
                    <AlertTitle>Business customer</AlertTitle>
                    <AlertDescription>The customer must reverse its input tax credit; the register keeps this credit note pending until then.</AlertDescription>
                </Alert>
            ) : null}
            <p className="text-sm text-muted-foreground">Once issued, a credit note can&apos;t be edited or deleted.</p>
        </div>
    );
}

/** Plan 11.2: a credit note by hand against an issued tax or supplementary invoice, previewed before it is issued. */
export default function CreditNoteModal({ onClose }: { onClose: () => void }) {
    const router = useRouter();
    const [idempotencyKey] = useState(() => crypto.randomUUID());
    const [bookingId, setBookingId] = useState("");
    const [targets, setTargets] = useState<Targets | null>(null);
    const [invoiceId, setInvoiceId] = useState<string | null>(null);
    const [taxable, setTaxable] = useState("");
    const [reason, setReason] = useState<CreditNoteReason | null>(null);
    const [details, setDetails] = useState("");
    const [refund, setRefund] = useState(false);
    const [manualRefund, setManualRefund] = useState(EMPTY_MANUAL_REFUND);
    const [sendEmail, setSendEmail] = useState(true);
    const [preview, setPreview] = useState<CreditNotePreview | null>(null);
    const [isPending, startTransition] = useTransition();

    const invoice = targets?.invoices.find((candidate) => candidate.invoiceId === invoiceId) ?? null;
    const needsManualRefund = refund && Boolean(invoice?.manualRefund);
    const taxableAmount = Number(taxable);
    const input: ManualCreditNoteInput | null = invoice && reason && taxableAmount > 0 && details.trim().length >= 5 && !(needsManualRefund && manualRefundInvalid(manualRefund))
        ? {
              invoiceId: invoice.invoiceId,
              taxableAmount: roundMoney(taxableAmount),
              reason,
              details: details.trim(),
              refund,
              sendEmail,
              ...(needsManualRefund ? manualRefundInput(manualRefund) : {}),
          }
        : null;

    const findBooking = () => startTransition(async () => {
        const res = await getCreditNoteTargetsAction({ bookingId: bookingId.trim() });
        if (!res.success || !res.data) {
            toast.error(res.error || "Couldn't find that booking");
            return;
        }
        setTargets(res.data);
        setInvoiceId(res.data.invoices.find((candidate) => candidate.remaining > 0)?.invoiceId ?? null);
    });

    const showPreview = () => input && startTransition(async () => {
        const res = await previewManualCreditNoteAction(input);
        if (!res.success || !res.data) {
            toast.error(res.error || "Couldn't prepare the preview");
            return;
        }
        setPreview(res.data);
    });

    const issue = () => input && startTransition(async () => {
        const res = await issueManualCreditNoteAction({ ...input, idempotencyKey });
        if (!res.success || !res.data) {
            toast.error(res.error || "Couldn't issue the credit note");
            return;
        }
        toast.success(`Credit note ${res.data.creditNotes.join(", ")} issued`);
        router.refresh();
        onClose();
    });

    const form = (
        <div className="flex flex-col gap-5">
            <form
                role="search"
                className="flex items-end gap-2"
                onSubmit={(event) => {
                    event.preventDefault();
                    findBooking();
                }}
            >
                <div className="min-w-0 flex-1">
                    <Input
                        id="credit-note-booking"
                        label="Booking ID"
                        placeholder="e.g. BKG-7K2M9QXA"
                        autoComplete="off"
                        value={bookingId}
                        onChange={(event) => setBookingId(event.target.value)}
                        disabled={isPending}
                    />
                </div>
                <Button type="submit" label="Find" icon={FiSearch} outline fit size="md" disabled={isPending || bookingId.trim().length < 3} />
            </form>

            {targets ? (
                targets.invoices.length === 0 ? (
                    <p className="text-sm text-muted-foreground">This booking has no issued tax or supplementary invoice yet.</p>
                ) : (
                    <>
                        <div className="flex flex-col gap-2">
                            <p className="text-sm font-medium text-foreground">Invoice for {targets.customer} at {targets.studio}</p>
                            <RadioGroup
                                aria-label="Invoice to credit"
                                options={targets.invoices.map((candidate) => ({
                                    value: candidate.invoiceId,
                                    label: candidate.number,
                                    hint: `${candidate.issuedAt ? formatISTDate(candidate.issuedAt) : ""} · ${formatINR(candidate.total)} · ${formatINR(candidate.remaining)} left`,
                                }))}
                                value={invoiceId}
                                onChange={(value) => {
                                    setInvoiceId(value);
                                    setRefund(false);
                                }}
                                disabled={isPending}
                            />
                        </div>
                        <Input
                            id="credit-note-amount"
                            label="Taxable amount"
                            description="GST is added on top"
                            type="number"
                            inputMode="decimal"
                            placeholder="e.g. 500.00"
                            min={0}
                            step="0.01"
                            value={taxable}
                            onChange={(event) => setTaxable(event.target.value)}
                            disabled={isPending || !invoice}
                        />
                        <Select<SelectOption>
                            inputId="credit-note-reason"
                            label="Reason"
                            placeholder="Choose a reason"
                            isSearchable={false}
                            options={REASON_OPTIONS}
                            value={REASON_OPTIONS.find((option) => option.value === reason) ?? null}
                            onChange={(option) => setReason((option?.value as CreditNoteReason | undefined) ?? null)}
                            isDisabled={isPending || !invoice}
                        />
                        <Textarea
                            id="credit-note-details"
                            label="Details"
                            placeholder="e.g. The lights in set 2 didn't work for the first hour"
                            rows={3}
                            maxLength={300}
                            value={details}
                            onChange={(event) => setDetails(event.target.value)}
                            disabled={isPending || !invoice}
                        />
                        <Switch
                            id="credit-note-refund"
                            label="Refund the customer"
                            description={invoice && invoice.refundable > 0 ? `Up to ${formatINR(invoice.refundable)} can be refunded` : "Nothing on this invoice can be refunded"}
                            checked={refund}
                            onChange={setRefund}
                            disabled={isPending || !invoice || invoice.refundable <= 0}
                        />
                        {needsManualRefund && <ManualRefundFields idPrefix="credit-note" value={manualRefund} onChange={setManualRefund} disabled={isPending} />}
                        <Switch id="credit-note-email" label="Email the customer" checked={sendEmail} onChange={setSendEmail} disabled={isPending} />
                    </>
                )
            ) : null}
        </div>
    );

    return (
        <Modal
            isOpen
            onCloseAction={onClose}
            title={preview ? "Check the credit note" : "New credit note"}
            customWidth="md:w-[560px]"
            customHeight="h-fit max-h-[90vh]"
            body={preview ? <PreviewDetails preview={preview} manualRefund={input?.manualRefundMode ? [input.manualRefundMode, input.manualRefundReference].filter(Boolean).join(", ") : null} /> : form}
            actionLabel={preview ? "Issue credit note" : "Preview"}
            onSubmitAction={preview ? issue : showPreview}
            actionDisabled={!input}
            isLoading={isPending}
            disabled={isPending}
            secondaryActionLabel={preview ? "Back" : "Cancel"}
            secondaryActionAction={preview ? () => setPreview(null) : onClose}
        />
    );
}
