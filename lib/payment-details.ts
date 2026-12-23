import 'server-only';

import type { PaymentDetails, Prisma } from '@prisma/client';

import { panFromGstin } from "@/lib/payout/breakdown";
import type { GstScheme } from "@/lib/payout/gstScheme";
import { ownerGstinStateCode } from "@/lib/payout/paymentForm";
import prisma from "@/lib/prismadb";
import { encryptionService } from "@/lib/security/encryption";

interface PaymentDetailsData {
    userId: string;
    accountHolderName: string;
    bankName: string;
    accountNumber?: string;
    ifscCode: string;
    companyName?: string | null;
    companyAddress?: string | null;
    gstin?: string | null;
    pan?: string | null;
    panIV?: string | null;
    cashfreeVendorId?: string;
    accountNumberIV?: string;
    gstinIV?: string | null;
    gstinStateCode?: string | null;
    gstScheme?: GstScheme | null;
    ifscCodeIV?: string;
    vendorIdIV?: string;
    encryptionVersion?: string;
}

export interface UpsertPaymentDetailsInput {
    userId: string;
    accountHolderName?: string;
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
    companyName?: string | null;
    companyAddress?: string | null;
    gstin?: string | null;
    /** Saved with a GSTIN and cleared with it. */
    gstScheme?: GstScheme | null;
    pan?: string | null;
    cashfreeVendorId?: string;
}

export interface SanitizedPaymentDetails {
    id: string;
    userId: string;
    accountHolderName: string;
    bankName: string;
    accountNumber: string;
    reAccountNumber: string;
    ifscCode: string;
    companyName?: string | null;
    companyAddress?: string | null;
    gstin?: string | null;
    pan?: string | null;
    cashfreeVendorId?: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface PaymentDetailsResponse {
    success: boolean;
    data?: SanitizedPaymentDetails;
    error?: string;
}

const maskGstin = (value: string) => encryptionService.mask(value, 4);

export interface DecryptedPaymentDetails extends Omit<PaymentDetails, 'accountNumber' | 'ifscCode' | 'gstin' | 'pan' | 'cashfreeVendorId'> {
    accountNumber: string;
    ifscCode: string;
    gstin: string | null;
    pan: string | null;
    cashfreeVendorId: string | null;
}

export const ownerGstSelect = {
    companyName: true,
    companyAddress: true,
    gstin: true,
    gstinIV: true,
} satisfies Prisma.PaymentDetailsSelect;

export type OwnerGstFields = Pick<PaymentDetails, 'companyName' | 'companyAddress' | 'gstin' | 'gstinIV'>;

export interface OwnerGstProfile {
    companyName: string | null;
    companyAddress: string | null;
    gstin: string | null;
}

export function decryptOwnerGstProfile(details: OwnerGstFields | null | undefined): OwnerGstProfile | null {
    if (!details) return null;
    let gstin = details.gstin;
    if (details.gstin && details.gstinIV) {
        try {
            gstin = encryptionService.decrypt({ encrypted: details.gstin, iv: details.gstinIV });
        } catch (error) {
            throw new Error('Critical: Failed to decrypt owner GSTIN', { cause: error });
        }
    }
    return { companyName: details.companyName, companyAddress: details.companyAddress, gstin };
}

/** A non-GST owner's PAN alone, so lists that need only the PAN pay for one decryption. */
function decryptOwnerPan(details: Pick<PaymentDetails, 'pan' | 'panIV'> | null | undefined): string | null {
    if (!details?.pan) return null;
    if (!details.panIV) return details.pan;
    try {
        return encryptionService.decrypt({ encrypted: details.pan, iv: details.panIV });
    } catch (error) {
        console.error('Failed to decrypt PAN:', error);
        return null;
    }
}

export const ownerTaxPanSelect = { ...ownerGstSelect, pan: true, panIV: true } satisfies Prisma.PaymentDetailsSelect;

/** The PAN an owner is taxed under: the one given, else the one inside its GSTIN. Unreadable details throw, so TDS is never taken at the no-PAN rate by mistake. */
export function ownerTaxPan(details: OwnerGstFields & Pick<PaymentDetails, 'pan' | 'panIV'> | null | undefined): string | null {
    if (!details?.pan) return panFromGstin(decryptOwnerGstProfile(details)?.gstin);
    return details.panIV ? encryptionService.decrypt({ encrypted: details.pan, iv: details.panIV }) : details.pan;
}

export function decryptOwnerPaymentDetails(paymentDetails: PaymentDetails | null | undefined): DecryptedPaymentDetails | null {
    if (!paymentDetails) return null;
    try {
        return decryptPaymentDetailsInternal(paymentDetails);
    } catch (error) {
        console.error("[PaymentDetails] Owner payment details could not be decrypted", error);
        return null;
    }
}

export function decryptPaymentDetailsInternal(paymentDetails: PaymentDetails): DecryptedPaymentDetails {
    let accountNumber = paymentDetails.accountNumber;
    if (paymentDetails.accountNumberIV) {
        try {
            accountNumber = encryptionService.decrypt({
                encrypted: paymentDetails.accountNumber,
                iv: paymentDetails.accountNumberIV
            });
        } catch (error) {
            console.error('[Decryption] Failed to decrypt account number. Data corrupted:', error);
            throw new Error('Critical: Failed to decrypt account number');
        }
    }

    let gstin = paymentDetails.gstin;
    if (paymentDetails.gstin && paymentDetails.gstinIV) {
        try {
            gstin = encryptionService.decrypt({
                encrypted: paymentDetails.gstin,
                iv: paymentDetails.gstinIV
            });
        } catch (error) {
            console.error('Failed to decrypt GSTIN:', error);
            gstin = null;
        }
    }

    const pan = decryptOwnerPan(paymentDetails);

    let ifscCode = paymentDetails.ifscCode;
    if (paymentDetails.ifscCode && paymentDetails.ifscCodeIV) {
        try {
            ifscCode = encryptionService.decrypt({
                encrypted: paymentDetails.ifscCode,
                iv: paymentDetails.ifscCodeIV
            });
        } catch (error) {
            console.error('[Decryption] Failed to decrypt IFSC Code. Data corrupted:', error);
            throw new Error('Critical: Failed to decrypt IFSC Code');
        }
    }

    let cashfreeVendorId = paymentDetails.cashfreeVendorId;
    if (paymentDetails.cashfreeVendorId && paymentDetails.vendorIdIV) {
        try {
            cashfreeVendorId = encryptionService.decrypt({
                encrypted: paymentDetails.cashfreeVendorId,
                iv: paymentDetails.vendorIdIV
            });
        } catch (error) {
            console.error('Failed to decrypt Cashfree Vendor ID:', error);
            cashfreeVendorId = null;
        }
    }

    return {
        ...paymentDetails,
        accountNumber,
        ifscCode,
        gstin,
        pan,
        cashfreeVendorId,
    };
}

export function decryptAndSanitizePaymentDetails(paymentDetails: PaymentDetails): SanitizedPaymentDetails {
    const decrypted = decryptPaymentDetailsInternal(paymentDetails);

    const maskedAccountNumber = encryptionService.mask(decrypted.accountNumber, 4);

    return {
        id: decrypted.id,
        userId: decrypted.userId,
        accountHolderName: decrypted.accountHolderName,
        bankName: decrypted.bankName,
        accountNumber: maskedAccountNumber,
        reAccountNumber: maskedAccountNumber,
        ifscCode: decrypted.ifscCode,
        companyName: decrypted.companyName,
        companyAddress: decrypted.companyAddress,
        gstin: decrypted.gstin ? maskGstin(decrypted.gstin) : null,
        pan: decrypted.pan ? maskGstin(decrypted.pan) : null,
        cashfreeVendorId: decrypted.cashfreeVendorId ? encryptionService.mask(decrypted.cashfreeVendorId) : null,
        createdAt: decrypted.createdAt.toISOString(),
        updatedAt: decrypted.updatedAt.toISOString(),
    };
}

async function getPaymentDetailsByUserId(userId: string): Promise<PaymentDetails | null> {
    try {
        return await prisma.paymentDetails.findFirst({
            where: { userId },
        });
    } catch (error) {
        console.error('Error fetching payment details:', error);
        throw new Error('Failed to fetch payment details');
    }
}

async function upsertPaymentDetails(data: PaymentDetailsData): Promise<PaymentDetails> {
    try {
        const existing = await prisma.paymentDetails.findFirst({
            where: { userId: data.userId },
        });

        const commonData: Record<string, unknown> = {
            updatedAt: new Date(),
        };

        if (data.accountHolderName !== undefined) commonData.accountHolderName = data.accountHolderName;
        if (data.bankName !== undefined) commonData.bankName = data.bankName;
        if (data.ifscCode !== undefined) {
            commonData.ifscCode = data.ifscCode;
            commonData.ifscCodeIV = data.ifscCodeIV ?? null;
        }
        if (data.companyName !== undefined) commonData.companyName = data.companyName ?? null;
        if (data.companyAddress !== undefined) commonData.companyAddress = data.companyAddress ?? null;

        if (data.gstin !== undefined) {
            commonData.gstin = data.gstin;
            commonData.gstinIV = data.gstinIV ?? null;
            commonData.gstinStateCode = data.gstinStateCode ?? null;
        }

        if (data.pan !== undefined) {
            commonData.pan = data.pan;
            commonData.panIV = data.panIV ?? null;
        }

        if (data.cashfreeVendorId !== undefined) {
            commonData.cashfreeVendorId = data.cashfreeVendorId;
            commonData.vendorIdIV = data.vendorIdIV ?? null;
        }

        if (existing) {
            const updateData: Record<string, unknown> = { ...commonData };
            if (data.accountNumber !== undefined) {
                updateData.accountNumber = data.accountNumber;
                updateData.accountNumberIV = data.accountNumberIV ?? null;
            }
            if (data.encryptionVersion !== undefined) {
                updateData.encryptionVersion = data.encryptionVersion;
            }

            return await prisma.paymentDetails.update({
                where: { id: existing.id },
                data: updateData,
            });
        }

        if (!data.accountNumber || !data.ifscCode || !data.bankName || !data.accountHolderName) {
            throw new Error('Complete bank details (account number, IFSC, bank name, holder name) are required to create payment details');
        }

        return await prisma.paymentDetails.create({
            data: {
                userId: data.userId,
                accountHolderName: data.accountHolderName,
                bankName: data.bankName,
                accountNumber: data.accountNumber,
                accountNumberIV: data.accountNumberIV ?? null,
                ifscCode: data.ifscCode,
                ifscCodeIV: data.ifscCodeIV ?? null,
                companyName: data.companyName ?? null,
                companyAddress: data.companyAddress ?? null,
                gstin: data.gstin ?? null,
                gstinIV: data.gstinIV ?? null,
                gstinStateCode: data.gstinStateCode ?? null,
                pan: data.pan ?? null,
                panIV: data.panIV ?? null,
                cashfreeVendorId: data.cashfreeVendorId ?? null,
                vendorIdIV: data.vendorIdIV ?? null,
                encryptionVersion: data.encryptionVersion ?? 'v1',
                createdAt: new Date(),
                updatedAt: new Date(),
            },
        });

    } catch (error) {
        console.error('Error upserting payment details:', error);
        throw error;
    }
}

export async function getPaymentDetailsSafe(userId: string): Promise<PaymentDetailsResponse> {
    try {
        const paymentDetails = await getPaymentDetailsByUserId(userId);
        if (!paymentDetails) return { success: true };

        return {
            success: true,
            data: decryptAndSanitizePaymentDetails(paymentDetails)
        };
    } catch (error) {
        console.error('getPaymentDetailsSafe error:', error);
        return { success: false, error: 'Failed to fetch and process payment details' };
    }
}

/** Encrypts an optional tax identifier (GSTIN, PAN): undefined or a masked value keeps what is stored, empty clears it. */
function encryptOptionalId(value: string | null | undefined): { value: string | null; iv: string | null } | undefined {
    if (value === undefined || (value !== null && value.includes('*'))) return undefined;
    const normalized = value?.trim().toUpperCase();
    if (!normalized) return { value: null, iv: null };
    const result = encryptionService.encrypt(normalized);
    return { value: result.encrypted, iv: result.iv };
}

export async function upsertPaymentDetailsSafe(input: UpsertPaymentDetailsInput): Promise<PaymentDetailsResponse> {
    try {
        const { accountNumber, ifscCode, gstin, gstScheme, pan, cashfreeVendorId, ...rest } = input;

        let encryptedAccountNumber = undefined;
        let accountNumberIV = undefined;
        if (accountNumber && !String(accountNumber).includes('*')) {
            const result = encryptionService.encrypt(String(accountNumber).trim());
            encryptedAccountNumber = result.encrypted;
            accountNumberIV = result.iv;
        }

        let encryptedIfscCode = undefined;
        let ifscCodeIV = undefined;
        if (ifscCode) {
            const result = encryptionService.encrypt(String(ifscCode).trim().toUpperCase());
            encryptedIfscCode = result.encrypted;
            ifscCodeIV = result.iv;
        }

        const encryptedGstin = encryptOptionalId(gstin);
        const encryptedPan = encryptOptionalId(pan);

        let encryptedVendorId = undefined;
        let vendorIdIV = undefined;
        if (cashfreeVendorId && !cashfreeVendorId.includes('*')) {
            const result = encryptionService.encrypt(cashfreeVendorId.trim());
            encryptedVendorId = result.encrypted;
            vendorIdIV = result.iv;
        }

        const paymentDetailsData: PaymentDetailsData = {
            ...rest,
            userId: input.userId,
            ...(encryptedIfscCode ? {
                ifscCode: encryptedIfscCode,
                ifscCodeIV: ifscCodeIV
            } : {}),
            ...(encryptedAccountNumber ? {
                accountNumber: encryptedAccountNumber,
                accountNumberIV: accountNumberIV
            } : {}),
            ...(encryptedGstin ? { gstin: encryptedGstin.value, gstinIV: encryptedGstin.iv, gstinStateCode: ownerGstinStateCode(gstin), gstScheme: encryptedGstin.value ? gstScheme ?? null : null } : {}),
            ...(encryptedPan ? { pan: encryptedPan.value, panIV: encryptedPan.iv } : {}),
            ...(encryptedVendorId ? {
                cashfreeVendorId: encryptedVendorId,
                vendorIdIV: vendorIdIV
            } : {}),
            encryptionVersion: encryptionService.getKeyVersion(),
        } as PaymentDetailsData;

        const result = await upsertPaymentDetails(paymentDetailsData);
        return {
            success: true,
            data: decryptAndSanitizePaymentDetails(result)
        };
    } catch (error) {
        console.error('upsertPaymentDetailsSafe error:', error);
        return { success: false, error: 'Failed to save and process payment details' };
    }
}

