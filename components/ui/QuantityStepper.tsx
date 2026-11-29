"use client";

import { cva } from "class-variance-authority";
import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

const box = cva("flex h-11 sm:h-8 items-center overflow-hidden rounded-full border border-border text-sm", {
  variants: { fill: { true: "w-full", false: "w-fit" } },
  defaultVariants: { fill: false },
});

const step =
  "flex h-full min-w-11 flex-1 cursor-pointer sm:min-w-9 items-center justify-center bg-muted text-base font-medium text-foreground transition-colors hover:bg-muted/70 focus-visible:bg-neutral-200 focus-visible:outline-none disabled:cursor-not-allowed disabled:text-muted-foreground/50";

const addButton = cva(
  "h-11 cursor-pointer rounded-full border border-foreground bg-foreground px-4 text-xs font-semibold sm:h-8 text-background transition-opacity hover:opacity-90 focus-visible:border-neutral-500 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: { fill: { true: "w-full", false: "w-fit" } },
    defaultVariants: { fill: false },
  }
);

type QuantityStepperProps = {
  value: number;
  onChange: (next: number) => void;
  max?: number;
  itemName: string;
  fill?: boolean;
  disabled?: boolean;
  className?: string;
};

export default function QuantityStepper({
  value,
  onChange,
  max = Number.POSITIVE_INFINITY,
  itemName,
  fill = false,
  disabled,
  className,
}: QuantityStepperProps) {
  const addRef = useRef<HTMLButtonElement>(null);
  const decrementRef = useRef<HTMLButtonElement>(null);
  const incrementRef = useRef<HTMLButtonElement>(null);
  const swapFocus = useRef(false);

  useEffect(() => {
    if (!swapFocus.current) return;
    swapFocus.current = false;
    if (value === 0) return addRef.current?.focus();
    (incrementRef.current?.disabled ? decrementRef : incrementRef).current?.focus();
  }, [value]);

  const change = (next: number) => {
    swapFocus.current = (value === 0) !== (next === 0);
    onChange(next);
  };

  if (max === 0) return <span className={cn("text-xs text-muted-foreground", className)}>Unavailable</span>;

  if (value === 0) {
    return (
      <button ref={addRef} type="button" disabled={disabled} onClick={() => change(1)} aria-label={`Add ${itemName}`} className={cn(addButton({ fill }), className)}>
        Add
      </button>
    );
  }

  return (
    <div role="group" aria-label={`${itemName} quantity`} className={cn(box({ fill }), className)}>
      <button ref={decrementRef} type="button" disabled={disabled} aria-label={`Remove one ${itemName}`} onClick={() => change(Math.max(0, value - 1))} className={step}>
        −
      </button>
      <span aria-live="polite" className="min-w-9 flex-1 text-center tabular-nums">{value}</span>
      <button ref={incrementRef} type="button" disabled={disabled || value >= max} aria-label={`Add one more ${itemName}`} onClick={() => change(Math.min(max, value + 1))} className={step}>
        +
      </button>
    </div>
  );
}
