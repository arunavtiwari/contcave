"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import React, { useEffect, useState, useTransition } from "react";
import { useForm } from "react-hook-form";

import GstSchemeField from "@/components/inputs/GstSchemeField";
import { FORM_LABEL_WIDTH, FormActions, FormSection } from "@/components/ui/FormSection";
import Input from "@/components/ui/Input";
import Skeleton from "@/components/ui/Skeleton";
import Switch from "@/components/ui/Switch";
import { toast } from "@/components/ui/Toast";
import { gstSchemeProblem } from "@/lib/payout/gstScheme";
import { TURNOVER_ABOVE_5CR_FIELD } from "@/lib/payout/paymentForm";
import { paymentDetailsFormSchema, PaymentDetailsFormValues } from "@/schemas/payment";
import { PaymentProfile } from "@/types/payment";

interface PaymentDetailsProps {
    paymentDetails?: PaymentProfile | null;
    onSave: (data: FormData, isUpdate: boolean) => Promise<void>;
    /** Admins only: flag studios over ₹5 crore turnover. */
    showTurnoverSwitch?: boolean;
}

const toFormValues = (data: PaymentProfile | null | undefined): PaymentDetailsFormValues => ({
    accountHolderName: data?.accountHolderName || "",
    bankName: data?.bankName || "",
    accountNumber: data?.accountNumber || "",
    reAccountNumber: data?.accountNumber || "",
    ifscCode: data?.ifscCode || "",
    companyName: data?.companyName || "",
    companyAddress: data?.companyAddress || "",
    gstin: data?.gstin || "",
    pan: data?.pan || "",
});

const PaymentDetails: React.FC<PaymentDetailsProps> = ({ paymentDetails, onSave, showTurnoverSwitch = false }) => {
    const [isSaving, startSaving] = useTransition();
    const isUpdate = Boolean(paymentDetails);

    const {
        register,
        handleSubmit,
        reset,
        setValue,
        watch,
        formState: { errors, isDirty, submitCount },
    } = useForm<PaymentDetailsFormValues>({
        resolver: zodResolver(paymentDetailsFormSchema),
        defaultValues: toFormValues(paymentDetails),
    });

    const savedTurnover = Boolean(paymentDetails?.turnoverAbove5Cr);
    const [turnoverAbove5Cr, setTurnoverAbove5Cr] = useState(savedTurnover);
    const turnoverDirty = showTurnoverSwitch && turnoverAbove5Cr !== savedTurnover;

    useEffect(() => {
        reset(toFormValues(paymentDetails));
        setTurnoverAbove5Cr(Boolean(paymentDetails?.turnoverAbove5Cr));
    }, [paymentDetails, reset]);

    const gstinValue = watch("gstin");
    const hasGst = Boolean(gstinValue && gstinValue.trim().length > 0 && !gstinValue.includes("*"));
    const isNewGstin = hasGst && gstinValue?.trim().toUpperCase() !== paymentDetails?.gstin?.toUpperCase();
    const field = (name: keyof PaymentDetailsFormValues) => ({
        id: name,
        register: register(name),
        errors,
        variant: "horizontal" as const,
        labelWidth: FORM_LABEL_WIDTH,
        size: "md" as const,
        disabled: isSaving,
    });

    const onSubmit = (values: PaymentDetailsFormValues) => {
        if (isNewGstin && gstSchemeProblem(values.gstScheme)) return;
        startSaving(async () => {
            const form = new FormData();
            form.append("accountHolderName", values.accountHolderName.trim());
            form.append("bankName", values.bankName.trim());
            form.append("accountNumber", values.accountNumber.trim());
            form.append("ifscCode", values.ifscCode.toUpperCase().trim());
            form.append("companyName", (values.companyName ?? "").trim());
            form.append("companyAddress", (values.companyAddress ?? "").trim());
            form.append("gstin", (values.gstin ?? "").toUpperCase().trim());
            if (isNewGstin && values.gstScheme) form.append("gstScheme", values.gstScheme);
            if (!values.gstin?.trim()) form.append("pan", (values.pan ?? "").toUpperCase().trim());
            if (showTurnoverSwitch) form.append(TURNOVER_ABOVE_5CR_FIELD, String(turnoverAbove5Cr));
            try {
                await onSave(form, isUpdate);
                reset(values);
                toast.success("Payment details saved");
            } catch (error) {
                toast.error(error instanceof Error ? error.message : "Payment details could not be saved");
            }
        });
    };

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="flex w-full flex-col gap-6">
            <FormSection title="Bank account information" subtitle="Where payouts are sent.">
                <Input {...field("accountHolderName")} label="Account holder name" required placeholder="e.g. John Doe" />
                <Input {...field("bankName")} label="Bank name" required placeholder="e.g. HDFC Bank" />
                <Input {...field("accountNumber")} label="Account number" required inputMode="numeric" placeholder="Enter account number" />
                <Input {...field("reAccountNumber")} label="Re-enter account number" required inputMode="numeric" placeholder="Re-enter account number" />
                <Input {...field("ifscCode")} label="IFSC code" required placeholder="e.g. HDFC0001234" maxLength={11} />
            </FormSection>

            <FormSection title="Tax information" subtitle="Used on GST invoices.">
                <Input {...field("companyName")} label="Company name" required={hasGst} placeholder="e.g. Acme Studios Pvt Ltd" />
                <Input {...field("companyAddress")} label="Registered address" required={hasGst} placeholder="e.g. 123 Studio Road, Sector 5, Mumbai" />
                <Input {...field("gstin")} label="GSTIN" placeholder="e.g. 07AAAAA0000A1Z5" maxLength={15} />
                {isNewGstin && (
                    <GstSchemeField
                        value={watch("gstScheme")}
                        onChange={(scheme) => setValue("gstScheme", scheme, { shouldDirty: true })}
                        showMissing={submitCount > 0}
                        disabled={isSaving}
                        variant="horizontal"
                        labelWidth={FORM_LABEL_WIDTH}
                    />
                )}
                {!gstinValue?.trim() && (
                    <Input {...field("pan")} label="PAN" required placeholder="e.g. ABCDE1234F" maxLength={10} autoCapitalize="characters" />
                )}
                {showTurnoverSwitch && (
                    <Switch
                        id={TURNOVER_ABOVE_5CR_FIELD}
                        label="Turnover above ₹5 crore"
                        description="Blocks business invoices for this studio"
                        variant="horizontal"
                        labelWidth={FORM_LABEL_WIDTH}
                        checked={turnoverAbove5Cr}
                        disabled={isSaving}
                        onChange={setTurnoverAbove5Cr}
                    />
                )}
            </FormSection>

            <FormActions
                isDirty={isDirty || turnoverDirty}
                isSaving={isSaving}
                onDiscard={() => {
                    reset(toFormValues(paymentDetails));
                    setTurnoverAbove5Cr(savedTurnover);
                }}
            />
        </form>
    );
};

const FieldSkeletons = ({ count }: { count: number }) => (
    <div className="space-y-4 rounded-xl border border-border p-6">
        {Array.from({ length: count }).map((_, i) => (
            <div key={i} className="flex w-full flex-col gap-1 sm:flex-row sm:items-center sm:gap-10">
                <div className={`flex min-h-5 items-center ${FORM_LABEL_WIDTH}`}>
                    <Skeleton className="h-4 w-36 rounded-md" />
                </div>
                <Skeleton className="h-11 w-full flex-1 rounded-xl" />
            </div>
        ))}
    </div>
);

const HeadingSkeleton = () => (
    <div className="flex flex-col gap-1.5">
        <Skeleton className="h-6 w-52 rounded-lg" />
        <Skeleton className="h-4 w-60 rounded-md" />
    </div>
);

export function PaymentDetailsSkeleton() {
    return (
        <div className="flex w-full flex-col gap-6">
            <div className="flex flex-col gap-4">
                <HeadingSkeleton />
                <FieldSkeletons count={5} />
            </div>
            <div className="flex flex-col gap-4">
                <HeadingSkeleton />
                <FieldSkeletons count={3} />
            </div>
            <Skeleton className="ml-auto h-10 w-20 rounded-xl" />
        </div>
    );
}

export default PaymentDetails;
