import { z } from 'zod';

import { GST_SCHEMES } from '@/lib/payout/gstScheme';
import { addGstinIssue } from '@/schemas/billing';

const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

/** Studio GSTIN: format, state code and check digit; a masked value means unchanged. */
const gstinField = z.string().superRefine((value, ctx) => {
    if (!value || value.includes('*')) return;
    addGstinIssue(value, ctx);
});

const panField = z.string()
    .refine((v) => !v || v.includes('*') || PAN_PATTERN.test(v.trim().toUpperCase()), 'Invalid PAN format (e.g. ABCDE1234F)');

export const paymentDetailsSchema = z.object({
    accountHolderName: z.string()
        .min(2, 'Account holder name must be at least 2 characters')
        .max(100, 'Account holder name is too long')
        .regex(/^[a-zA-Z\s.'-]+$/, 'Invalid characters in account holder name'),
    bankName: z.string()
        .min(1, 'Bank name is required')
        .max(100, 'Bank name is too long'),
    accountNumber: z.string()
        .max(20, 'Account number is too long')
        .refine((v) => !v || v.includes('*') || (/^\d+$/.test(v) && v.length >= 9), 'Account number must be 9-20 digits'),
    ifscCode: z.string()
        .min(1, 'IFSC code is required')
        .refine((v) => /^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(v.trim()), 'Invalid IFSC format'),
    companyName: z.string()
        .max(100, 'Company name is too long')
        .optional()
        .nullable(),
    companyAddress: z.string()
        .max(500, 'Address is too long')
        .optional()
        .nullable(),
    gstin: gstinField.optional().nullable(),
    gstScheme: z.enum(GST_SCHEMES).optional(),
    pan: panField.optional().nullable(),
});

export const paymentDetailsFormSchema = z.object({
    accountHolderName: z.string()
        .min(2, 'Account holder name must be at least 2 characters')
        .max(100, 'Account holder name is too long')
        .regex(/^[a-zA-Z\s.'-]+$/, 'Invalid characters in account holder name'),
    bankName: z.string()
        .min(1, 'Bank name is required')
        .max(100, 'Bank name is too long'),
    accountNumber: z.string()
        .min(1, 'Account number is required')
        .max(20, 'Account number is too long'),
    reAccountNumber: z.string()
        .min(1, 'Re-entering account number is required')
        .max(20, 'Account number is too long'),
    ifscCode: z.string()
        .min(1, 'IFSC code is required')
        .refine((v) => /^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(v.trim()), 'Invalid IFSC code format (e.g. HDFC0001234)'),
    companyName: z.string()
        .max(100, 'Company name is too long')
        .optional()
        .or(z.literal('')),
    companyAddress: z.string()
        .max(500, 'Company address is too long')
        .optional()
        .or(z.literal('')),
    gstin: gstinField.optional().or(z.literal('')),
    gstScheme: z.enum(GST_SCHEMES).optional(),
    pan: panField.optional().or(z.literal('')),
}).superRefine((data, ctx) => {
    if (!data.gstin?.trim() && !data.pan?.trim()) {
        ctx.addIssue({
            code: "custom",
            path: ['pan'],
            message: 'PAN is required when there is no GSTIN',
        });
    }

    const isMasked = data.accountNumber.includes('*');
    if (!isMasked) {
        if (!/^\d+$/.test(data.accountNumber)) {
            ctx.addIssue({
                code: "custom",
                path: ['accountNumber'],
                message: 'Account number must contain only digits',
            });
        }
        if (data.accountNumber.length < 9) {
            ctx.addIssue({
                code: "custom",
                path: ['accountNumber'],
                message: 'Account number must be at least 9 digits',
            });
        }
    }
    if (data.accountNumber !== data.reAccountNumber) {
        ctx.addIssue({
            code: "custom",
            path: ['reAccountNumber'],
            message: 'Account numbers do not match',
        });
    }

    const hasGst = Boolean(data.gstin && data.gstin.trim().length > 0 && !data.gstin.includes('*'));
    if (hasGst) {
        if (!data.companyName || data.companyName.trim().length < 2) {
            ctx.addIssue({
                code: "custom",
                path: ['companyName'],
                message: 'Company name is required when GST is provided',
            });
        }
        if (!data.companyAddress || data.companyAddress.trim().length < 5) {
            ctx.addIssue({
                code: "custom",
                path: ['companyAddress'],
                message: 'Registered business address is required when GST is provided',
            });
        }
    }
});

export type PaymentDetailsFormValues = z.infer<typeof paymentDetailsFormSchema>;

export const paymentDetailsUpdateSchema = paymentDetailsSchema.partial();


