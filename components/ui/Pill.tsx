import { cva, type VariantProps } from "class-variance-authority";
import React from "react";
import { IconType } from "react-icons";

import { cn } from "@/lib/utils";

const pillVariants = cva(
    "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap font-medium tracking-wider rounded-full border border-transparent transition-all",
    {
        variants: {
            variant: {
                solid: "bg-foreground text-background",
                subtle: "bg-foreground/10 text-foreground",
                glass: "glass backdrop-blur-3xl! text-foreground border-border/40",
                secondary: "bg-neutral-100 text-neutral-900 border-neutral-200",
                neutral: "bg-neutral-50 text-neutral-600",
                destructive: "bg-destructive text-destructive-foreground",
                success: "bg-success/10 text-success-text",
                warning: "bg-warning/10 text-warning-text",
                danger: "bg-destructive/10 text-danger-text",
                info: "bg-info/10 text-info",
                "card-feature": "bg-muted text-muted-foreground",
                outline: "bg-white border-neutral-200 text-neutral-600 rounded-lg",
                fact: "bg-background border-border text-foreground tracking-normal [&>svg]:size-4 [&>svg]:text-muted-foreground",
                "verified-button": "bg-white border-success text-success-text",
                "curated-button": "bg-white border-warning text-neutral-500",
            },
            size: {
                xs: "px-2 h-6 text-[10px] max-md:h-7 max-md:text-xs",
                sm: "px-2.5 h-7 text-xs",
                md: "px-3 h-9 text-sm",
            },
        },
        defaultVariants: {
            variant: "subtle",
            size: "sm",
        },
    }
);

interface PillProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, "onClick">, VariantProps<typeof pillVariants> {
    label: string | React.ReactNode;
    icon?: IconType;
}

const Pill: React.FC<PillProps> = ({
    label,
    variant,
    size,
    icon: Icon,
    className,
    ...props
}) => {
    return (
        <span
            className={cn(pillVariants({ variant, size, className }))}
            {...props}
        >
            {Icon && <Icon className="shrink-0" size={size === "xs" ? 10 : 12} />}
            <span className="inline-flex items-center leading-none [text-box:trim-both_cap_alphabetic]">{label}</span>
        </span>
    );
};

export default Pill;