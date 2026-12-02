"use client";

import type { ReactNode } from "react";
import { FiCheckCircle, FiDownload, FiEdit2, FiEye, FiFileText } from "react-icons/fi";

import type { FinanceTabData } from "@/app/actions/adminFinanceActions";
import { CompactPill, documentDelivery, MutedDash } from "@/components/admin/bookings/shared";
import { alignClass, FINANCE_COLUMNS } from "@/components/admin/finance/financeColumns";
import RowActions, { type RowAction } from "@/components/ui/RowActions";
import { TableCell, TableRow } from "@/components/ui/Table";
import Tooltip from "@/components/ui/Tooltip";
import { documentTypeLabel } from "@/lib/admin/documentLabels";
import type { FinanceDocumentRow } from "@/lib/admin/financeDocuments";
import type { FinanceTab } from "@/lib/admin/financeFilters";
import { type MonthlyStatement, type PayoutStatement, SETTLED_OUTSIDE_LABEL } from "@/lib/admin/settlements";
import { formatINR, formatISTDate, formatShortDate } from "@/lib/utils";

export type StatementView = { kind: "payout"; statement: PayoutStatement } | { kind: "monthly"; statement: MonthlyStatement };

type Handlers = {
    month: string;
    canEditOwners: boolean;
    canRecordReversal: boolean;
    onEditOwner: (ownerId: string) => void;
    onRecordReversal: (document: FinanceDocumentRow) => void;
    onViewStatement: (view: StatementView) => void;
};

const money = (value: number) => <span className="tabular-nums">{formatINR(value)}</span>;

function Truncated({ text, sub }: { text: string; sub?: string | null }) {
    return (
        <Tooltip content={text}>
            <div className="max-w-44 min-w-0">
                <div className="truncate">{text}</div>
                {sub ? <div className="mt-1 truncate text-xs text-muted-foreground">{sub}</div> : null}
            </div>
        </Tooltip>
    );
}

function Row({ tab, cells, actions, label }: { tab: FinanceTab; cells: ReactNode[]; actions: RowAction[]; label: string }) {
    const columns = FINANCE_COLUMNS[tab];
    return (
        <TableRow className="align-top">
            {cells.map((cell, index) => (
                <TableCell key={columns[index].label} className={alignClass(columns[index].align)}>
                    {cell}
                </TableCell>
            ))}
            <TableCell className="text-right">
                <RowActions ariaLabel={`Actions for ${label}`} emptyTooltip="No actions" actions={actions} />
            </TableCell>
        </TableRow>
    );
}

const pdfActions = (url: string): RowAction[] =>
    url ? [{ label: "View PDF", icon: FiEye, href: url }, { label: "Download PDF", icon: FiDownload, href: `${url}?download=1` }] : [];

const shortDate = (value: string) => <span className="whitespace-nowrap">{formatShortDate(value)}</span>;

const issued = (value: string | null) => (value ? shortDate(value) : <MutedDash title="Not issued yet" />);

function DeliveryPill({ document }: { document: FinanceDocumentRow }) {
    const delivery = documentDelivery(document);
    return <CompactPill label={delivery.label} variant={delivery.variant} />;
}

function documentRow(tab: "documents" | "ownerDocuments", document: FinanceDocumentRow, handlers: Handlers) {
    const number = <Truncated text={document.number} sub={document.bookingId} />;
    const cells = tab === "documents"
        ? [
              number,
              <span className="whitespace-nowrap">{documentTypeLabel(document.documentType)}</span>,
              <Truncated key="customer" text={document.partyName} />,
              <Truncated key="studio" text={document.studioName ?? "Studio"} sub={document.ownerName} />,
              document.sellerGstin ? <span className="font-mono text-xs">{document.sellerGstin}</span> : <MutedDash title="Not recorded on legacy documents" />,
              issued(document.issuedAt),
              money(document.total),
              <DeliveryPill key="delivery" document={document} />,
          ]
        : [number, <span className="whitespace-nowrap">{documentTypeLabel(document.documentType)}</span>, <Truncated key="owner" text={document.partyName} />, issued(document.issuedAt), money(document.total), <DeliveryPill key="delivery" document={document} />];
    const reversal: RowAction[] = document.reversalPending && handlers.canRecordReversal
        ? [{ label: "Record customer's reversal", icon: FiCheckCircle, onSelect: () => handlers.onRecordReversal(document) }]
        : [];
    return <Row key={`${document.kind}-${document.id}`} tab={tab} label={document.number} cells={cells} actions={[...pdfActions(document.url), ...reversal]} />;
}

const deductionsOf = (statement: { bookingValue: number; gst: number; netPaid: number }) => statement.netPaid - statement.bookingValue - statement.gst;

function PayoutStatusPill({ payout }: { payout: PayoutStatement }) {
    if (payout.settledOutside) return <CompactPill label="Outside ContCave" variant="secondary" title={SETTLED_OUTSIDE_LABEL} />;
    return <CompactPill label={payout.paidAt ? "Paid" : "Not paid yet"} variant={payout.paidAt ? "success" : "warning"} />;
}

const ownerAction = (handlers: Handlers, ownerId: string): RowAction[] =>
    handlers.canEditOwners ? [{ label: "Edit owner", icon: FiEdit2, onSelect: () => handlers.onEditOwner(ownerId) }] : [];

/** The rows of the active Finance tab. */
export default function FinanceTableRows({ data, tab, handlers }: { data: FinanceTabData; tab: FinanceTab; handlers: Handlers }) {
    switch (data.kind) {
        case "documents":
            return <>{data.rows.map((document) => documentRow(tab === "ownerDocuments" ? "ownerDocuments" : "documents", document, handlers))}</>;
        case "settlements":
            return (
                <>
                    {data.rows.map((payout) => {
                        const href = `/api/documents/statements/payout/${payout.transactionId}`;
                        return (
                            <Row
                                key={payout.transactionId}
                                tab="settlements"
                                label={payout.bookingId}
                                cells={[
                                    <Truncated key="booking" text={payout.bookingId} sub={payout.studioName} />,
                                    <Truncated key="owner" text={payout.ownerName} />,
                                    payout.settledOutside ? <MutedDash title={SETTLED_OUTSIDE_LABEL} /> : payout.paidAt ? shortDate(payout.paidAt) : payout.dueAt ? <span className="whitespace-nowrap">Due {formatISTDate(payout.dueAt, { day: "numeric", month: "short" })}</span> : <MutedDash />,
                                    money(payout.bookingValue + payout.gst),
                                    money(deductionsOf(payout)),
                                    money(payout.netPaid),
                                    <PayoutStatusPill key="status" payout={payout} />,
                                ]}
                                actions={[
                                    { label: "View statement", icon: FiFileText, onSelect: () => handlers.onViewStatement({ kind: "payout", statement: payout }) },
                                    { label: "Download PDF", icon: FiDownload, href: `${href}?download=1` },
                                ]}
                            />
                        );
                    })}
                </>
            );
        case "statements":
            return (
                <>
                    {data.rows.map((statement) => {
                        const href = `/api/documents/statements/owner/${statement.ownerId}?month=${handlers.month}`;
                        const difference = statement.commissionDifference;
                        const tie = difference === null
                            ? <CompactPill label="No invoice" variant="secondary" />
                            : Math.abs(difference) < 0.01
                              ? <CompactPill label="Matches" variant="success" />
                              : <CompactPill label={`Differs by ${formatINR(Math.abs(difference))}`} variant="warning" />;
                        return (
                            <Row
                                key={statement.ownerId}
                                tab="statements"
                                label={statement.ownerName}
                                cells={[
                                    <Truncated key="owner" text={statement.ownerName} />,
                                    <span key="count" className="tabular-nums">{statement.payouts.length}</span>,
                                    money(statement.bookingValue + statement.gst),
                                    money(deductionsOf(statement)),
                                    money(statement.netPaid),
                                    statement.commissionInvoices.length
                                        ? <Truncated key="invoices" text={statement.commissionInvoices.map((invoice) => invoice.number).join(", ")} />
                                        : <MutedDash title="No commission invoice this month" />,
                                    tie,
                                ]}
                                actions={[
                                    { label: "View statement", icon: FiFileText, onSelect: () => handlers.onViewStatement({ kind: "monthly", statement }) },
                                    { label: "Download PDF", icon: FiDownload, href: `${href}&download=1` },
                                    ...statement.commissionInvoices.map((invoice) => ({ label: `Download ${invoice.number}`, icon: FiDownload, href: `/api/documents/invoices/${invoice.id}?download=1` })),
                                ]}
                            />
                        );
                    })}
                </>
            );
        case "gstinMismatch":
            return (
                <>
                    {data.rows.map((row) => (
                        <Row
                            key={`${row.ownerId}-${row.listingId}`}
                            tab="gstinMismatch"
                            label={row.ownerName}
                            cells={[<Truncated key="owner" text={row.ownerName} />, row.gstinState, <Truncated key="studio" text={row.studioName} />, row.studioState]}
                            actions={ownerAction(handlers, row.ownerId)}
                        />
                    ))}
                </>
            );
        case "missingPan":
            return (
                <>
                    {data.rows.map((row) => (
                        <Row
                            key={row.ownerId}
                            tab="missingPan"
                            label={row.ownerName}
                            cells={[<Truncated key="owner" text={row.ownerName} />, <Truncated key="email" text={row.email || "-"} />, row.phone || <MutedDash />, <span key="studios" className="tabular-nums">{row.studios}</span>]}
                            actions={ownerAction(handlers, row.ownerId)}
                        />
                    ))}
                </>
            );
        case "gstThreshold":
            return (
                <>
                    {data.rows.map((row) => (
                        <Row
                            key={row.ownerId}
                            tab="gstThreshold"
                            label={row.ownerName}
                            cells={[<Truncated key="owner" text={row.ownerName} />, row.state, money(row.threshold), money(row.fyPayouts), <span key="share" className="tabular-nums">{row.share}%</span>]}
                            actions={ownerAction(handlers, row.ownerId)}
                        />
                    ))}
                </>
            );
    }
}
