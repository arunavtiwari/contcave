import "server-only";

import { CashfreeVendorNotFoundError, cfEnsureVendor, cfUpdateVendor } from "@/lib/cashfree/cashfree";
import { deliverableEmail } from "@/lib/email/placeholder";
import { sendBankDetailsChangedOwner } from "@/lib/email/templates";
import { UserFacingError } from "@/lib/errors";
import { normalizeGstin } from "@/lib/invoice/gstin";
import { decryptPaymentDetailsInternal, type PaymentDetailsResponse, upsertPaymentDetailsSafe } from "@/lib/payment-details";
import { type GstScheme, gstSchemeProblem } from "@/lib/payout/gstScheme";
import { panBlindIndex } from "@/lib/payout/panIndex";
import { withoutMaskedFields } from "@/lib/payout/paymentForm";
import prisma from "@/lib/prismadb";
import { encryptionService } from "@/lib/security/encryption";
import { paymentDetailsSchema, paymentDetailsUpdateSchema } from "@/schemas/payment";

export type PayoutOwner = {
    id: string;
    name: string | null;
    email: string | null;
    phone: string | null;
    email_verified: boolean;
    phone_verified: boolean;
    aadhaar_verified: boolean;
    bank_verified: boolean;
};

type SavedPaymentDetails = { data: PaymentDetailsResponse["data"]; message: string };

async function saveVendorId(ownerId: string, vendorId: string) {
    const encrypted = encryptionService.encrypt(vendorId);
    await prisma.paymentDetails.update({
        where: { userId: ownerId },
        data: { cashfreeVendorId: encrypted.encrypted, vendorIdIV: encrypted.iv, encryptionVersion: encryptionService.getKeyVersion() },
    });
}

async function tellOwnerBankChanged(owner: PayoutOwner) {
    const toEmail = deliverableEmail(owner.email);
    if (!toEmail) return;
    await sendBankDetailsChangedOwner({ toEmail, toName: owner.name || "there" }).catch((error) => {
        console.error("[PaymentDetails] Bank change email failed:", error);
    });
}

/**
 * Validates, encrypts and saves an owner's payout details, then keeps their Cashfree vendor in step.
 * Used by the owner's own form and by admins editing an owner, so both follow the same rules.
 */
export async function savePaymentDetails(owner: PayoutOwner, raw: Record<string, string>): Promise<SavedPaymentDetails> {
    const existing = await prisma.paymentDetails.findUnique({ where: { userId: owner.id } });
    const validated = (existing ? paymentDetailsUpdateSchema : paymentDetailsSchema).parse(withoutMaskedFields(raw));
    const hasGstin = validated.gstin === undefined ? Boolean(existing?.gstin) : Boolean(validated.gstin?.trim());
    const hasPan = validated.pan === undefined ? Boolean(existing?.pan) : Boolean(validated.pan?.trim());
    if (!hasGstin && !hasPan) throw new UserFacingError("PAN is required when there is no GSTIN");

    const payoutVerificationComplete = Boolean(
        owner.email_verified && owner.phone_verified && owner.aadhaar_verified && owner.bank_verified && owner.email && owner.phone
    );
    const previous = existing && (validated.accountNumber || validated.ifscCode || validated.gstin) ? decryptPaymentDetailsInternal(existing) : null;
    const newGstin = Boolean(validated.gstin) && normalizeGstin(validated.gstin) !== normalizeGstin(previous?.gstin);
    const schemeProblem = newGstin ? gstSchemeProblem(validated.gstScheme) : null;
    if (schemeProblem) throw new UserFacingError(schemeProblem);

    const bankChanged = Boolean(previous?.cashfreeVendorId) && (
        (Boolean(validated.accountNumber) && validated.accountNumber !== previous?.accountNumber)
        || (Boolean(validated.ifscCode) && validated.ifscCode?.toUpperCase() !== previous?.ifscCode?.toUpperCase())
    );
    if (bankChanged && !payoutVerificationComplete) {
        throw new UserFacingError("Finish verifying the email, phone and identity on this account before changing the bank account.");
    }

    const result = await upsertPaymentDetailsSafe({
        userId: owner.id,
        accountHolderName: validated.accountHolderName,
        bankName: validated.bankName,
        accountNumber: validated.accountNumber,
        ifscCode: validated.ifscCode,
        companyName: validated.companyName === "" ? null : validated.companyName || undefined,
        companyAddress: validated.companyAddress === "" ? null : validated.companyAddress || undefined,
        gstin: validated.gstin === "" ? null : validated.gstin || undefined,
        gstScheme: newGstin ? validated.gstScheme : existing?.gstScheme as GstScheme | null | undefined,
        pan: validated.pan === "" ? null : validated.pan || undefined,
    });
    if (!result.success) throw new Error(result.error || "Failed to save payment details");
    if (validated.pan !== undefined) {
        const pan = validated.pan?.trim();
        await prisma.paymentDetails.update({ where: { userId: owner.id }, data: { panHash: pan ? panBlindIndex(pan) : null } });
    }
    if (bankChanged) {
        await prisma.paymentDetails.update({ where: { userId: owner.id }, data: { bankChangedAt: new Date() } });
        await tellOwnerBankChanged(owner);
    }

    if (!payoutVerificationComplete) {
        return {
            data: result.data,
            message: "Payment details saved. Complete identity and bank verification before Cashfree payout onboarding.",
        };
    }

    try {
        const record = await prisma.paymentDetails.findUnique({ where: { userId: owner.id } });
        const decrypted = record ? decryptPaymentDetailsInternal(record) : null;
        if (!decrypted) return { data: result.data, message: "Payment details saved successfully" };

        const vendor = {
            display_name: owner.name || decrypted.accountHolderName,
            email: owner.email || undefined,
            phone: owner.phone || undefined,
            account_holder: decrypted.accountHolderName,
            account_number: decrypted.accountNumber,
            ifsc: decrypted.ifscCode,
        };

        if (!decrypted.cashfreeVendorId) {
            await saveVendorId(owner.id, await cfEnsureVendor({ ...vendor, vendor_id: `v_${owner.id}`, gstin: decrypted.gstin || undefined }));
            return { data: result.data, message: "Payment details saved successfully" };
        }

        const updatePayload: Parameters<typeof cfUpdateVendor>[1] = {};
        if (validated.accountNumber || validated.ifscCode || validated.accountHolderName) {
            const accountHolder = validated.accountHolderName || decrypted.accountHolderName || undefined;
            const accountNumber = validated.accountNumber || decrypted.accountNumber || undefined;
            const ifsc = (validated.ifscCode || decrypted.ifscCode)?.toUpperCase();
            if (accountHolder && accountNumber && ifsc) {
                updatePayload.bank = { account_holder: accountHolder, account_number: accountNumber, ifsc };
            }
        }
        if (validated.gstin !== undefined) {
            const gstin = validated.gstin || null;
            updatePayload.kyc_details = {
                account_type: gstin ? "BUSINESS" : "INDIVIDUAL",
                business_type: gstin ? "B2B" : "Miscellaneous",
                ...(gstin ? { gst: gstin.toUpperCase() } : {}),
            };
        }
        if (Object.keys(updatePayload).length === 0) return { data: result.data, message: "Payment details saved successfully" };

        try {
            await cfUpdateVendor(decrypted.cashfreeVendorId, updatePayload);
        } catch (error) {
            if (!(error instanceof CashfreeVendorNotFoundError)) throw error;
            const gstin = validated.gstin === undefined ? decrypted.gstin || undefined : validated.gstin || undefined;
            await saveVendorId(owner.id, await cfEnsureVendor({ ...vendor, vendor_id: decrypted.cashfreeVendorId, gstin }));
        }
    } catch (syncError) {
        console.error("[PaymentDetails] Cashfree vendor sync failed:", syncError);
        if (process.env.NODE_ENV === "production") {
            throw new UserFacingError(
                "Bank details were saved, but payout-provider synchronization failed. Please retry before accepting bookings.",
                502
            );
        }
        console.warn("[PaymentDetails] Bypassing Cashfree vendor sync failure in non-production mode");
    }

    return { data: result.data, message: "Payment details saved successfully" };
}
