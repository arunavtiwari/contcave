type TransactionDisplayStatus = 'Pending' | 'Successful' | 'Failed' | 'Refunded';

export interface Transaction {
    id: string;
    businessName?: string;
    merchant?: string;
    date: string;
    guestName?: string;
    customerName?: string;
    amount: number;
    currency?: string;
    status: TransactionDisplayStatus;
    description?: string;
    paymentMethod?: string;
    merchantTransactionId?: string;
    reservationId?: string;
    bookingId?: string;
    listingId?: string;
    failureReason?: string;
    /** Customer tax invoice for this payment, once its PDF is stored. */
    invoiceId?: string;
    invoiceNumber?: string;
}

