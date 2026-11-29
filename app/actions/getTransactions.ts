import "server-only";

import { Prisma, TransactionStatus } from '@prisma/client';

import { CUSTOMER_INVOICE_TYPES, invoiceCoveredTransactionIds } from "@/lib/invoice/documentTypes";
import prisma from "@/lib/prismadb";

export function mapTransactionStatus(
    status: TransactionStatus
): 'Pending' | 'Successful' | 'Failed' | 'Refunded' {
    switch (status) {
        case 'PENDING':
            return 'Pending';
        case 'SUCCESS':
            return 'Successful';
        case 'FAILED':
        case 'CANCELLED':
        case 'EXPIRED':
            return 'Failed';
        case 'REFUNDED':
            return 'Refunded';
        default:
            return 'Pending';
    }
}

type GetTransactionsOptions = {
    ownerView?: boolean;
    page?: number;
    limit?: number;
};

export async function getTransactionsPage(
    userId: string,
    options: GetTransactionsOptions = {}
) {
    try {
        const ownerView = options.ownerView === true;
        const requestedPage = typeof options.page === "number" && Number.isFinite(options.page)
            ? Math.max(1, Math.floor(options.page))
            : 1;
        const limit = typeof options.limit === "number" && Number.isFinite(options.limit)
            ? Math.min(100, Math.max(1, Math.floor(options.limit)))
            : 50;
        const where: Prisma.TransactionWhereInput = ownerView
            ? {
                OR: [
                    { listing: { userId } },
                    { reservation: { listing: { userId } } },
                ],
            }
            : { userId };

        const total = await prisma.transaction.count({ where });
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const page = Math.min(requestedPage, totalPages);
        const transactions = await prisma.transaction.findMany({
            where,
            include: {
                user: {
                    select: {
                        name: true,
                        email: true,
                    },
                },
                reservation: {
                    select: {
                        id: true,
                        bookingId: true,
                        startDate: true,
                        user: {
                            select: {
                                name: true,
                            },
                        },
                        listing: {
                            select: {
                                title: true,
                            },
                        },
                    },
                },
                listing: {
                    select: {
                        title: true,
                    },
                },
            },
            orderBy: {
                createdAt: 'desc',
            },
            skip: (page - 1) * limit,
            take: limit,
        });

        // Customer invoices for these payments, in one query. Only stored PDFs are linked; the
        // document route checks that the viewer is the customer or the studio's owner.
        const invoices = transactions.length > 0
            ? await prisma.invoice.findMany({
                where: {
                    OR: [
                        { transactionId: { in: transactions.map((transaction) => transaction.id) } },
                        { transactionIds: { hasSome: transactions.map((transaction) => transaction.id) } },
                    ],
                    documentType: { in: CUSTOMER_INVOICE_TYPES },
                    invoiceUrl: { not: "" },
                },
                select: { id: true, invoiceNumber: true, transactionId: true, transactionIds: true },
                orderBy: { createdAt: "desc" },
            })
            : [];
        const invoiceByTransaction = new Map<string, { id: string; invoiceNumber: string }>();
        for (const invoice of invoices) {
            for (const transactionId of invoiceCoveredTransactionIds(invoice)) {
                if (!invoiceByTransaction.has(transactionId)) invoiceByTransaction.set(transactionId, invoice);
            }
        }

        const transformedTransactions = transactions.map((transaction) => ({
            id: transaction.id,
            businessName:
                transaction.listing?.title ||
                transaction.reservation?.listing?.title ||
                'N/A',
            merchant: transaction.paymentMethod || 'Unknown',
            date: transaction.createdAt.toISOString(),
            customerName: transaction.reservation?.user?.name || transaction.user?.name || 'N/A',
            amount: transaction.amount,
            currency: 'INR',
            status: mapTransactionStatus(transaction.status),
            reservationId: transaction.reservationId || undefined,
            listingId: transaction.listingId || undefined,
            bookingId: transaction.bookingId || transaction.reservation?.bookingId || undefined,
            invoiceId: invoiceByTransaction.get(transaction.id)?.id,
            invoiceNumber: invoiceByTransaction.get(transaction.id)?.invoiceNumber,
        }));

        return {
            transactions: transformedTransactions,
            pagination: {
                page,
                limit,
                total,
                totalPages,
            },
        };
    } catch (error: unknown) {
        console.error("Failed to fetch transactions", error);
        throw error;
    }
}

export default async function getTransactions(userId: string, options: GetTransactionsOptions = {}) {
    return (await getTransactionsPage(userId, options)).transactions;
}
