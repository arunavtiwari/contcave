"use client";
import React from "react";
import { FiDownload, FiEye } from "react-icons/fi";

import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import Pill from "@/components/ui/Pill";
import RowActions, { type RowAction } from "@/components/ui/RowActions";
import Skeleton from "@/components/ui/Skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import { formatINR, formatISTDateTime } from "@/lib/utils";
import { Transaction } from "@/types/transaction";

export type TransactionAudience = "owner" | "customer";

interface TransactionHistoryProps {
    transactions?: Transaction[];
    loading?: boolean;
    error?: string | null;
    onRetry?: () => void;
    audience?: TransactionAudience;
    showHeading?: boolean;
}

const STATUS_VARIANT = {
    Successful: "success",
    Pending: "warning",
    Failed: "danger",
    Refunded: "neutral",
} as const satisfies Record<Transaction["status"], "success" | "warning" | "danger" | "neutral">;

const DATE_TIME: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true };

type PaymentRow = {
    id: string;
    studio: string;
    date: string;
    bookingId: string;
    payer: string;
    amount: string;
    status: Transaction["status"];
    actions: RowAction[];
    actionsLabel: string;
};

function toRow(transaction: Transaction): PaymentRow {
    const invoice = transaction.invoiceId ? `/api/documents/invoices/${transaction.invoiceId}` : null;
    return {
        id: transaction.id,
        studio: transaction.businessName || "Studio",
        date: formatISTDateTime(transaction.date, DATE_TIME),
        bookingId: transaction.bookingId || "—",
        payer: transaction.customerName || "—",
        amount: formatINR(transaction.amount),
        status: transaction.status,
        actions: invoice
            ? [
                { label: "View invoice", icon: FiEye, href: invoice },
                { label: "Download invoice", icon: FiDownload, href: `${invoice}?download=1` },
            ]
            : [],
        actionsLabel: `Invoice for booking ${transaction.bookingId ?? transaction.id}`,
    };
}

const StatusPill = ({ status }: { status: Transaction["status"] }) => (
    <Pill label={status} variant={STATUS_VARIANT[status]} size="sm" className="tracking-normal" />
);

const RowMenu = ({ row }: { row: PaymentRow }) => (
    <RowActions ariaLabel={row.actionsLabel} actions={row.actions} emptyTooltip="Invoice not ready yet" />
);

function PaymentsTable({ rows, audience }: { rows: PaymentRow[]; audience: TransactionAudience }) {
    return (
        <Table aria-label="Payments">
            <TableHeader>
                <TableRow>
                    <TableHead>Studio</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Booking</TableHead>
                    {audience === "owner" && <TableHead>Customer</TableHead>}
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                    <TableHead className="w-24 text-center">Actions</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {rows.map((row) => (
                    <TableRow key={row.id}>
                        <TableCell className="max-w-56 truncate font-medium">{row.studio}</TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{row.date}</TableCell>
                        <TableCell className="whitespace-nowrap">{row.bookingId}</TableCell>
                        {audience === "owner" && <TableCell className="max-w-40 truncate">{row.payer}</TableCell>}
                        <TableCell className="text-right font-medium tabular-nums">{row.amount}</TableCell>
                        <TableCell className="text-center"><StatusPill status={row.status} /></TableCell>
                        <TableCell className="text-center"><RowMenu row={row} /></TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}

function PaymentsList({ rows, audience }: { rows: PaymentRow[]; audience: TransactionAudience }) {
    return (
        <ul className="divide-y divide-border rounded-xl border border-border bg-background">
            {rows.map((row) => (
                <li key={row.id} className="flex items-start gap-3 p-4">
                    <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-foreground">{row.studio}</p>
                        <p className="mt-0.5 text-sm text-muted-foreground">{row.date}</p>
                        <p className="mt-0.5 truncate text-sm text-muted-foreground">
                            {audience === "owner" ? `${row.bookingId}, ${row.payer}` : row.bookingId}
                        </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <span className="font-semibold tabular-nums text-foreground">{row.amount}</span>
                        <StatusPill status={row.status} />
                    </div>
                    <RowMenu row={row} />
                </li>
            ))}
        </ul>
    );
}

const TransactionHistory: React.FC<TransactionHistoryProps> = ({
    transactions = [],
    loading = false,
    error = null,
    onRetry,
    audience = "owner",
    showHeading = true,
}) => {
    if (loading) {
        return <TransactionHistorySkeleton showHeading={showHeading} />;
    }

    if (error) {
        return (
            <div className="flex flex-col items-center gap-4 py-10 text-center">
                <p className="text-danger-text">{error}</p>
                {onRetry && <Button label="Retry" rounded onClick={onRetry} fit />}
            </div>
        );
    }

    const rows = transactions.map(toRow);

    return (
        <div className="flex w-full flex-col gap-5">
            {showHeading && <Heading title="Transaction history" subtitle="Your past payments." variant="h4" />}
            {rows.length === 0 ? (
                <p className="py-10 text-center text-muted-foreground">No payments yet</p>
            ) : (
                <>
                    <div className="hidden md:block"><PaymentsTable rows={rows} audience={audience} /></div>
                    <div className="md:hidden"><PaymentsList rows={rows} audience={audience} /></div>
                </>
            )}
        </div>
    );
};

export function TransactionHistorySkeleton({ count = 3, showHeading = true }: { count?: number; showHeading?: boolean }) {
    return (
        <div className="flex w-full flex-col gap-5">
            {showHeading && (
                <div className="flex flex-col gap-1">
                    <Skeleton className="h-7 w-48 rounded-lg" />
                    <Skeleton className="h-5 w-40 rounded-md" />
                </div>
            )}
            <div className="overflow-hidden rounded-2xl border border-border">
                <Skeleton className="hidden h-10 w-full rounded-none md:block" />
                {Array.from({ length: count }).map((_, index) => (
                    <div key={index} className="flex items-center gap-4 border-t border-border p-4 first:border-t-0 md:first:border-t">
                        <Skeleton className="h-5 w-40 rounded-md" />
                        <Skeleton className="ml-auto h-5 w-16 rounded-md" />
                        <Skeleton className="h-7 w-20 rounded-full" />
                        <Skeleton className="size-10 shrink-0 rounded-xl" />
                    </div>
                ))}
            </div>
        </div>
    );
}

export default TransactionHistory;
