"use client";

import * as Radix from "@radix-ui/react-switch";
import { cva } from "class-variance-authority";
import { FaBolt } from "react-icons/fa";

import FormField, { fieldDescribedBy } from "@/components/ui/FormField";
import { useToggleMotion } from "@/hooks/useToggleMotion";
import { cn } from "@/lib/utils";

const track = cva(
    "peer relative inline-flex shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-neutral-200 transition-colors duration-380 ease-[cubic-bezier(.5,0,.2,1)] outline-none focus-visible:border-neutral-500 disabled:cursor-not-allowed disabled:opacity-50 after:absolute after:content-[''] sm:after:hidden",
    {
        variants: {
            size: { default: "h-[26px] w-12 after:-inset-y-[11px] after:inset-x-0", sm: "h-[22px] w-10 after:-inset-y-[13px] after:-inset-x-1" },
            tone: { default: "data-[state=checked]:bg-neutral-900", success: "data-[state=checked]:bg-success" },
        },
        defaultVariants: { size: "default", tone: "default" },
    }
);

const thumb = cva(
    "pointer-events-none flex items-center justify-center rounded-full bg-white origin-left data-[state=checked]:origin-right in-[button:enabled:active]:scale-x-122 [transition:translate_228ms_cubic-bezier(.5,0,.2,1),scale_140ms_ease-out]",
    {
        variants: {
            size: {
                default: "size-5 translate-x-px data-[state=checked]:translate-x-[23px]",
                sm: "size-4 translate-x-px data-[state=checked]:translate-x-[19px]",
            },
        },
        defaultVariants: { size: "default" },
    }
);

export interface SwitchProps {
    checked?: boolean;
    onChange?: (checked: boolean) => void;
    disabled?: boolean;
    id?: string;
    "aria-label"?: string;
    className?: string;
    size?: "default" | "sm";
    tone?: "default" | "success";
    styleVariant?: "default" | "bolt";
    label?: string;
    description?: string;
    required?: boolean;
    variant?: "vertical" | "horizontal";
    error?: string;
    labelWidth?: string;
    childWidth?: "full" | "auto";
}

export default function Switch({
    checked = false,
    onChange,
    disabled,
    id,
    "aria-label": ariaLabel,
    className,
    size = "default",
    tone = "default",
    styleVariant = "default",
    label,
    description,
    required,
    variant = "vertical",
    error,
    labelWidth,
    childWidth,
}: SwitchProps) {
    const { moving, markPressed } = useToggleMotion(checked);

    return (
        <FormField
            id={id}
            label={label}
            description={description}
            required={required}
            variant={variant}
            error={error}
            labelWidth={labelWidth}
            childWidth={childWidth}
        >
            <Radix.Root
                id={id}
                checked={checked}
                onCheckedChange={(next) => {
                    markPressed();
                    onChange?.(next);
                }}
                disabled={disabled}
                aria-label={ariaLabel ?? label}
                aria-describedby={fieldDescribedBy(id, { description, error })}
                className={cn(track({ size, tone }), className)}
            >
                <Radix.Thumb className={cn(thumb({ size }), moving && (checked ? "animate-switch-on" : "animate-switch-off"))}>
                    {styleVariant === "bolt" && checked && (
                        <FaBolt aria-hidden="true" className={cn("text-warning-text", size === "sm" ? "size-2.5" : "size-3.5")} />
                    )}
                </Radix.Thumb>
            </Radix.Root>
        </FormField>
    );
}
