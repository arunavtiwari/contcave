"use client";

import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";

import { cn } from "@/lib/utils";

export const toggleChipVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border font-medium transition-colors focus-visible:border-foreground focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40",
  {
    variants: {
      size: {
        xs: "h-11 px-2.5 text-[11px] sm:h-7",
        sm: "h-11 px-3 text-xs sm:h-8",
        md: "h-11 px-4 text-sm sm:h-10",
      },
      selected: {
        true: "border-foreground bg-foreground text-background focus-visible:border-neutral-500",
        false: "border-border bg-background text-foreground hover:bg-muted",
      },
    },
    defaultVariants: { size: "sm", selected: false },
  }
);

type ToggleChipProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> &
  Omit<VariantProps<typeof toggleChipVariants>, "selected"> & {
    selected?: boolean;
  };

export default function ToggleChip({ selected, size, className, ...props }: ToggleChipProps) {
  return (
    <button
      type="button"
      aria-pressed={props.role ? undefined : selected}
      className={cn(toggleChipVariants({ size, selected: Boolean(selected) }), className)}
      {...props}
    />
  );
}
