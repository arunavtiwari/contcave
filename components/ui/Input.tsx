"use client";

import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { FieldErrors, UseFormRegisterReturn } from "react-hook-form";
import { FaIndianRupeeSign } from "react-icons/fa6";

import FormField, { fieldDescribedBy } from "@/components/ui/FormField";
import { cn } from "@/lib/utils";
import { cleanNumberInput, parseNumberInput } from "@/lib/utils/numberInput";

/** The field's shell: border, height and the slots beside the text. */
export const inputVariants = cva(
    "flex items-center w-full bg-background border border-border rounded-xl transition-all duration-150 overflow-hidden disabled:opacity-50 disabled:cursor-not-allowed text-foreground group",
    {
        variants: {
            size: {
                xs: "h-8 text-xs rounded-lg",
                sm: "h-10 text-sm rounded-xl",
                md: "h-11 text-sm rounded-xl",
                lg: "h-12 text-base rounded-xl",
            },
            error: {
                true: "border-destructive focus-within:border-destructive",
                false: "border-border hover:border-foreground/40 focus-within:border-foreground",
            },
        },
        defaultVariants: {
            size: "sm",
            error: false,
        },
    }
);

type InputSize = NonNullable<VariantProps<typeof inputVariants>["size"]>;

/** The text control inside the shell, for callers that bring their own input element (cmdk). */
export const inputControl = (size: InputSize, hasLeading: boolean) =>
    cn(
        "flex-1 bg-transparent border-none focus:ring-0 focus:outline-none outline-none h-full w-full min-w-0 placeholder:text-muted-foreground/70",
        size === "xs" ? "text-base sm:text-xs pr-2" : size === "lg" ? "text-base pr-4" : "text-base sm:text-sm pr-3.5",
        hasLeading ? "pl-2" : size === "xs" ? "pl-2" : size === "lg" ? "pl-4" : "pl-3.5"
    );

/** The non-interactive slot before the text (an icon or unit). */
export const INPUT_LEADING = "pl-3.5 flex items-center justify-center pointer-events-none text-muted-foreground text-sm select-none shrink-0";
/** The same slot as a shaded, full-height block, for fixed text the value continues (a URL). */
const INPUT_LEADING_SHADED = cn(INPUT_LEADING, "h-full px-2.5 lg:px-3.5 bg-muted border-r border-border text-xs lg:text-sm");
/** The slot after the text (actions). */
export const INPUT_TRAILING = "pr-3 flex items-center justify-center shrink-0";

export interface InputProps
    extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size" | "onChange">,
        Omit<VariantProps<typeof inputVariants>, "error"> {
    label?: string;
    description?: string;
    hint?: string;
    register?: UseFormRegisterReturn;
    id: string;
    error?: string;
    errors?: FieldErrors;
    customLeftContent?: React.ReactNode;
    shadedLeftContent?: boolean;
    customRightContent?: React.ReactNode;
    variant?: "vertical" | "horizontal";
    labelWidth?: string;
    onNumberChange?: (value: number) => void;
    onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
    formatPrice?: boolean;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
    ({
        className,
        type = "text",
        label,
        description,
        hint,
        formatPrice,
        register,
        id,
        required,
        error,
        errors,
        customLeftContent,
        shadedLeftContent = false,
        customRightContent,
        variant = "vertical",
        labelWidth,
        size,
        onNumberChange,
        onChange,
        ...props
    }, ref) => {
        const errorMsg = (errors?.[id]?.message as string) || error;
        const hasError = Boolean(errorMsg);

        const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
            if (type === "number") {
                const allowDecimal = props.inputMode === "decimal";
                e.target.value = cleanNumberInput(e.target.value, allowDecimal);
                onNumberChange?.(parseNumberInput(e.target.value, allowDecimal));
            }
            if (onChange) onChange(e);
            if (register?.onChange) register.onChange(e);
        };

        const renderedType = type === "number" ? "text" : type;
        const inputMode = type === "number" ? "numeric" : props.inputMode ?? (type === "email" ? "email" : undefined);

        return (
            <FormField
                id={id}
                label={label}
                description={description}
                hint={hint}
                error={errorMsg}
                required={required}
                variant={variant}
                labelWidth={labelWidth}
            >
                <div className={cn(
                    inputVariants({
                        size,
                        error: hasError,
                    }),
                    className
                )}>
                    {customLeftContent && (
                        <div className={shadedLeftContent ? INPUT_LEADING_SHADED : INPUT_LEADING}>{customLeftContent}</div>
                    )}

                    {formatPrice && (
                        <div className="pl-3.5 flex items-center justify-center pointer-events-none text-muted-foreground shrink-0">
                            <FaIndianRupeeSign size={size === "sm" ? 13 : 15} />
                        </div>
                    )}

                    <input
                        id={id}
                        aria-describedby={fieldDescribedBy(id, { description, error: errorMsg })}
                        aria-invalid={hasError || undefined}
                        type={renderedType}
                        inputMode={inputMode}
                        className={inputControl(size ?? "sm", Boolean(customLeftContent || formatPrice))}
                        ref={ref}
                        required={required}
                        {...register}
                        onChange={handleChange}
                        {...props}
                        onWheel={(e) => {
                            if (type === 'number') {
                                (e.target as HTMLInputElement).blur();
                            }
                        }}
                    />

                    {customRightContent && <div className={INPUT_TRAILING}>{customRightContent}</div>}
                </div>
            </FormField>
        );
    }
);
Input.displayName = "Input";

export default Input;
