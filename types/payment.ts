export interface PaymentProfile {
    id: string;
    userId?: string;
    accountHolderName?: string;
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
    companyName?: string;
    companyAddress?: string;
    gstin?: string;
    turnoverAbove5Cr?: boolean;
    [key: string]: unknown;
}
