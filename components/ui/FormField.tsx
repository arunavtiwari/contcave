"use client";

import React, { useId } from "react";
import { FiAlertCircle } from "react-icons/fi";

import InfoHint from "@/components/ui/InfoHint";
import { cn } from "@/lib/utils";

interface FormFieldProps {
    id?: string;
    label?: string;
    description?: string;
    hint?: string;
    error?: string;
    required?: boolean;
    variant?: "vertical" | "horizontal";
    align?: "center" | "start";
    children: React.ReactNode;
    className?: string;
    labelWidth?: string;
    childWidth?: "full" | "auto";
}

export const RequiredMark = () => <span aria-hidden="true" className="text-danger-text ml-1">*</span>;

const descriptionId = (id: string) => `${id}-description`;
const errorId = (id: string) => `${id}-error`;

export function fieldDescribedBy(id: string | undefined, { description, error }: { description?: string; error?: string }) {
    if (!id) return undefined;
    const ids = [description && descriptionId(id), error && errorId(id)].filter(Boolean);
    return ids.length > 0 ? ids.join(" ") : undefined;
}

const FormField = ({
    id,
    label,
    description,
    hint,
    error,
    required,
    variant = "vertical",
    align = "center",
    children,
    className,
    labelWidth = "sm:w-1/3",
    childWidth = "full",
}: FormFieldProps) => {
    const isHorizontal = variant === "horizontal";
    const generatedId = useId();
    const fieldId = id ?? generatedId;
    const labelId = `${fieldId}-label`;
    const isGroup = !id;
    const LabelTag = isGroup ? "span" : "label";

    return (
        <div
            role={isGroup && label ? "group" : undefined}
            aria-labelledby={isGroup && label ? labelId : undefined}
            aria-describedby={isGroup && label ? fieldDescribedBy(fieldId, { description, error }) : undefined}
            className={cn(
                "flex w-full gap-1",
                isHorizontal
                    ? cn("flex-col sm:flex-row sm:gap-10",
                        childWidth === "auto" && "sm:justify-between",
                        align === "center" ? "sm:items-center" : "sm:items-start"
                    )
                    : "flex-col gap-1.5",
                className
            )}
        >
            {label && (
                <div className={cn("flex min-w-0 flex-col gap-0.5", isHorizontal && labelWidth)}>
                    <div className="flex items-center gap-1">
                        <LabelTag
                            id={labelId}
                            htmlFor={id}
                            className="text-sm font-medium leading-5 text-foreground"
                        >
                            {label}
                            {required && <RequiredMark />}
                        </LabelTag>
                        {hint && <InfoHint label={label}>{hint}</InfoHint>}
                    </div>
                    {description && (
                        <p id={descriptionId(fieldId)} className="text-xs leading-4 text-muted-foreground">
                            {description}
                        </p>
                    )}
                </div>
            )}

            <div className={cn(
                "flex flex-col items-stretch",
                isHorizontal
                    ? cn(childWidth === "auto" ? "sm:w-auto shrink-0 sm:items-end" : "flex-1 w-full")
                    : "flex-1 w-full"
            )}>
                {children}

                {error && (
                    <div
                        id={errorId(fieldId)}
                        role="alert"
                        aria-live="polite"
                        className="flex items-center gap-1.5 mt-1.5 text-xs font-medium text-danger-text animate-in fade-in-50 slide-in-from-top-0.5 duration-150"
                    >
                        <FiAlertCircle className="size-3.5 shrink-0 stroke-[2.25]" aria-hidden="true" />
                        <span>{error}</span>
                    </div>
                )}
            </div>
        </div>
    );
};

export default FormField;
