"use client";

import type { StatementView } from "@/components/admin/finance/FinanceTableRows";
import Modal from "@/components/modals/Modal";
import { DetailItem, DetailSection } from "@/components/ui/DetailList";
import { SETTLED_OUTSIDE_LABEL } from "@/lib/admin/settlements";
import { formatINR, formatISTDate } from "@/lib/utils";

const amount = (value: number) => <span className="tabular-nums">{formatINR(value)}</span>;

function PayoutDetails({ statement }: { statement: Extract<StatementView, { kind: "payout" }>["statement"] }) {
    return (
        <div className="flex flex-col gap-5">
            <DetailSection title="Payout">
                <DetailItem label="Owner" value={statement.ownerName} />
                <DetailItem label="Studio" value={statement.studioName} />
                <DetailItem label="Booking" value={statement.bookingId} />
                <DetailItem label="Payout date" value={statement.settledOutside ? SETTLED_OUTSIDE_LABEL : statement.paidAt ? formatISTDate(statement.paidAt) : "Not paid yet"} />
                <DetailItem label="Bank reference" value={statement.reference || "Not recorded"} />
            </DetailSection>
            <DetailSection title="Amounts">
                {statement.lines.map((line) => <DetailItem key={line.label} label={line.label} value={amount(line.amount)} />)}
                <DetailItem label={statement.settledOutside ? "Owed to the studio" : "Net paid"} value={<strong>{amount(statement.netPaid)}</strong>} />
            </DetailSection>
        </div>
    );
}

function MonthlyDetails({ statement }: { statement: Extract<StatementView, { kind: "monthly" }>["statement"] }) {
    const invoices = statement.commissionInvoices;
    return (
        <div className="flex flex-col gap-5">
            <DetailSection title="Month">
                <DetailItem label="Owner" value={statement.ownerName} />
                <DetailItem label="Payouts" value={statement.payouts.length} />
                <DetailItem label="Booking value" value={amount(statement.bookingValue)} />
                <DetailItem label="GST" value={amount(statement.gst)} />
                <DetailItem label="Commission" value={amount(-statement.commission)} />
                <DetailItem label="GST on commission" value={amount(-statement.commissionGst)} />
                <DetailItem label="TCS" value={amount(-statement.tcs)} />
                <DetailItem label="TDS" value={amount(-statement.tds)} />
                <DetailItem label="Recovery" value={amount(-statement.recovery)} />
                <DetailItem label="Net paid" value={<strong>{amount(statement.netPaid)}</strong>} />
            </DetailSection>
            <DetailSection title={invoices.length > 1 ? "Commission documents" : "Commission invoice"}>
                {invoices.length ? (
                    <>
                        {invoices.map((invoice) => (
                            <DetailItem key={invoice.id} label={invoice.number} value={<>{amount(invoice.taxableValue)} + GST {amount(invoice.gstAmount)}</>} />
                        ))}
                        <DetailItem label="Difference from payouts" value={amount(statement.commissionDifference ?? 0)} />
                    </>
                ) : (
                    <DetailItem label="Number" value="None this month" />
                )}
            </DetailSection>
            <DetailSection title="Payouts">
                {statement.payouts.map((payout) => (
                    <DetailItem
                        key={payout.transactionId}
                        label={`${payout.bookingId} · ${payout.paidAt ? formatISTDate(payout.paidAt) : "Not paid yet"}`}
                        value={amount(payout.netPaid)}
                    />
                ))}
            </DetailSection>
        </div>
    );
}

/** A settlement statement on screen, with its PDF one click away. */
export default function StatementModal({ view, month, onClose }: { view: StatementView | null; month: string; onClose: () => void }) {
    if (!view) return null;
    const href = view.kind === "payout"
        ? `/api/documents/statements/payout/${view.statement.transactionId}?download=1`
        : `/api/documents/statements/owner/${view.statement.ownerId}?month=${month}&download=1`;
    return (
        <Modal
            isOpen
            onCloseAction={onClose}
            title={view.kind === "payout" ? `Settlement for ${view.statement.bookingId}` : `${view.statement.ownerName}, monthly statement`}
            customWidth="max-w-2xl"
            body={view.kind === "payout" ? <PayoutDetails statement={view.statement} /> : <MonthlyDetails statement={view.statement} />}
            actionLabel="Download PDF"
            onSubmitAction={() => window.location.assign(href)}
            secondaryActionLabel="Close"
            secondaryActionAction={onClose}
        />
    );
}
