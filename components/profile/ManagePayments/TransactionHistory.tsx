"use client";
import React from "react";
import { FiDownload, FiEye } from "react-icons/fi";

import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import Pill from "@/components/ui/Pill";
import RowActions from "@/components/ui/RowActions";
import Skeleton from "@/components/ui/Skeleton";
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
    Failed: "destructive",
    Refunded: "neutral",
} as const satisfies Record<Transaction["status"], "success" | "warning" | "destructive" | "neutral">;

const DATE_TIME: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true };

const listClass = "divide-y divide-border rounded-xl border border-border bg-background";
const rowClass = "flex items-center gap-3 px-4 py-4 sm:gap-4 sm:px-5";

function TransactionHeading() {
    return <Heading title="Transaction history" subtitle="Your past payments." variant="h4" />;
}

function TransactionRow({ transaction, audience }: { transaction: Transaction; audience: TransactionAudience }) {
    const meta = [
        formatISTDateTime(transaction.date, DATE_TIME),
        transaction.bookingId ? `Booking ${transaction.bookingId}` : null,
        audience === "owner" && transaction.customerName ? `Paid by ${transaction.customerName}` : null,
    ].filter((item): item is string => Boolean(item));
    const invoiceActions = transaction.invoiceId
        ? [
            { label: "View invoice", icon: FiEye, href: `/api/documents/invoices/${transaction.invoiceId}` },
            { label: "Download invoice", icon: FiDownload, href: `/api/documents/invoices/${transaction.invoiceId}?download=1` },
        ]
        : [];

    return (
        <li className={rowClass}>
            <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-foreground">{transaction.businessName || "Studio"}</p>
                <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
                    {meta.map((item) => <span key={item} className="max-w-full truncate">{item}</span>)}
                </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
                <span className="font-semibold tabular-nums text-foreground">{formatINR(transaction.amount)}</span>
                <Pill label={transaction.status} variant={STATUS_VARIANT[transaction.status]} size="xs" className="tracking-normal" />
            </div>
            <RowActions
                ariaLabel={`Invoice for booking ${transaction.bookingId ?? transaction.id}`}
                actions={invoiceActions}
                emptyTooltip="Invoice not ready yet"
            />
        </li>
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

    return (
        <div className="flex w-full flex-col gap-5">
            {showHeading && <TransactionHeading />}
            {transactions.length === 0 ? (
                <p className="py-10 text-center text-muted-foreground">No payments yet</p>
            ) : (
                <ul className={listClass}>
                    {transactions.map((transaction) => (
                        <TransactionRow key={transaction.id} transaction={transaction} audience={audience} />
                    ))}
                </ul>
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
            <ul className={listClass}>
                {Array.from({ length: count }).map((_, index) => (
                    <li key={index} className={rowClass}>
                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                            <Skeleton className="h-5 w-40 max-w-full rounded-md" />
                            <Skeleton className="h-4 w-72 max-w-full rounded-md" />
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                            <Skeleton className="h-5 w-16 rounded-md" />
                            <Skeleton className="h-6 w-20 rounded-full" />
                        </div>
                        <Skeleton className="size-10 shrink-0 rounded-xl" />
                    </li>
                ))}
            </ul>
        </div>
    );
}

export default TransactionHistory;
