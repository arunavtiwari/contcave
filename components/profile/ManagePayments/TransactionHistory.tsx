"use client";
import React from "react";
import { FiDownload, FiEye } from "react-icons/fi";

import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import Pill from "@/components/ui/Pill";
import Skeleton from "@/components/ui/Skeleton";
import { formatINR, formatISTDate, formatISTTime } from "@/lib/utils";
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

const TransactionHistory: React.FC<TransactionHistoryProps> = ({
    transactions = [],
    loading = false,
    error = null,
    onRetry,
    audience = "owner",
    showHeading = true,
}) => {
    const heading = showHeading
        ? <Heading title="Transaction History" subtitle="View your past transactions." variant="h4" />
        : null;
    const getStatusVariant = (status: string): "success" | "warning" | "destructive" | "neutral" => {
        switch (status.toLowerCase()) {
            case 'pending':
                return 'warning';
            case 'successful':
            case 'success':
                return 'success';
            case 'failed':
            case 'failure':
                return 'destructive';
            default:
                return 'neutral';
        }
    };

    const formatDate = (dateString: string | Date) => {
        const datePart = formatISTDate(dateString, { day: 'numeric', month: 'short', year: 'numeric' });
        const timePart = formatISTTime(dateString);
        return { datePart, timePart };
    };

    const formatCurrency = (amount: number, _currency: string = ''): string => {
        return formatINR(amount);
    };

    const getBusinessName = (transaction: Transaction): string => {
        return transaction.businessName || 'N/A';
    };

    const getCustomerName = (transaction: Transaction): string => {
        return transaction.customerName || 'N/A';
    };

    if (loading) {
        return <TransactionHistorySkeleton showHeading={showHeading} />;
    }


    if (error) {
        return (
            <div className="flex flex-col w-full gap-5">
                <div className="text-center py-10">
                    <p className="text-danger-text mb-4">{error}</p>
                    {onRetry && (
                        <div className="flex justify-center">
                            <Button
                                label="Retry"
                                rounded
                                onClick={onRetry}
                                className="w-auto px-4"
                            />
                        </div>
                    )}
                </div>
            </div>
        );
    }


    if (!transactions || transactions.length === 0) {
        return (
            <div className="flex flex-col w-full gap-5">
                {heading}
                <div className="text-center py-10">
                    <p className="text-muted-foreground">No transactions found</p>
                </div>
            </div>
        );
    }


    return (
        <div className="flex flex-col w-full gap-5">
            {heading}
            <div className="space-y-6">
                {transactions.map((transaction, index) => {
                    const { datePart, timePart } = formatDate(transaction.date);
                    const businessName = getBusinessName(transaction);
                    const customerName = getCustomerName(transaction);
                    const details = [
                        ...(audience === "owner" ? [{ label: "Customer", value: customerName }] : []),
                        {
                            label: "Booking ID",
                            value: transaction.bookingId ? `#${transaction.bookingId}` : "N/A",
                            valueClassName: "break-all"
                        },
                        { label: "Amount", value: formatCurrency(transaction.amount, transaction.currency) },
                        {
                            label: "Status",
                            value: (
                                <Pill
                                    label={transaction.status}
                                    variant={getStatusVariant(transaction.status)}
                                    size="xs"
                                />
                            )
                        }
                    ];

                    return (
                        <div
                            key={transaction.id || index}
                            className="flex flex-col gap-5 rounded-xl border border-border p-5 lg:flex-row lg:items-center"
                        >
                            <div className="w-full min-w-0 lg:basis-[42%] flex flex-col gap-1">
                                <div className="text-sm font-normal">
                                    {businessName}
                                </div>
                                <div className="text-sm font-semibold">
                                    <span>{datePart} </span>|
                                    <span> {timePart}</span>
                                </div>
                                {transaction.invoiceId && (
                                    <div className="mt-2 flex flex-wrap items-center gap-2">
                                        <span className="text-xs text-muted-foreground">
                                            Invoice <span className="font-mono text-foreground">{transaction.invoiceNumber}</span>
                                        </span>
                                        <Button
                                            href={`/api/documents/invoices/${transaction.invoiceId}`}
                                            target="_blank"
                                            icon={FiEye}
                                            isIconOnly
                                            outline
                                            size="sm"
                                            aria-label={`View invoice ${transaction.invoiceNumber}`}
                                            tooltip="View invoice"
                                        />
                                        <Button
                                            href={`/api/documents/invoices/${transaction.invoiceId}?download=1`}
                                            icon={FiDownload}
                                            isIconOnly
                                            outline
                                            size="sm"
                                            aria-label={`Download invoice ${transaction.invoiceNumber}`}
                                            tooltip="Download invoice"
                                        />
                                    </div>
                                )}
                            </div>
                            <div className="w-full lg:basis-[58%]">
                                <div className={`grid grid-cols-2 gap-4 sm:gap-5 lg:gap-6 ${audience === "owner" ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
                                    {details.map(({ label, value, valueClassName }, idx) => (
                                        <div key={idx} className="min-w-0 text-left lg:text-center flex flex-col gap-1 items-center">
                                            <div className="text-sm font-semibold text-muted-foreground">{label}</div>
                                            <div className={`text-sm font-semibold text-foreground wrap-break-word ${valueClassName ?? ""}`}>{value}</div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

interface TransactionHistorySkeletonProps {
    count?: number;
    showHeading?: boolean;
}

export function TransactionHistorySkeleton({ count = 3, showHeading = true }: TransactionHistorySkeletonProps) {
    return (
        <div className="flex flex-col w-full gap-5">
            {showHeading && (
                <div className="flex flex-col gap-1.5">
                    <Skeleton className="h-6 w-44 rounded-lg" />
                    <Skeleton className="h-4 w-56 rounded-md" />
                </div>
            )}

            {/* List of Transaction Cards */}
            <div className="space-y-6">
                {Array.from({ length: count }).map((_, i) => (
                    <div
                        key={i}
                        className="flex flex-col gap-5 rounded-xl border border-border p-5 lg:flex-row lg:items-center"
                    >
                        {/* Business info & date */}
                        <div className="w-full min-w-0 lg:basis-[42%] flex flex-col gap-2">
                            <Skeleton className="h-4 w-40 rounded-md" />
                            <Skeleton className="h-4 w-28 rounded-md" />
                        </div>

                        {/* Transaction metrics */}
                        <div className="w-full lg:basis-[58%]">
                            <div className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4 lg:gap-6">
                                {Array.from({ length: 4 }).map((_, idx) => (
                                    <div key={idx} className="min-w-0 text-left lg:text-center flex flex-col gap-1.5 items-center">
                                        <Skeleton className="h-3.5 w-16 rounded-md" />
                                        <Skeleton className="h-4 w-20 rounded-md" />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

export default TransactionHistory;



