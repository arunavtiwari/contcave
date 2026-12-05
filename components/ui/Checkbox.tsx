"use client";

import * as Radix from "@radix-ui/react-checkbox";
import { type ComponentPropsWithoutRef, forwardRef } from "react";
import { IoCheckmark } from "react-icons/io5";

import { cn } from "@/lib/utils";

const BOX = "flex size-4.5 shrink-0 items-center justify-center rounded-md border transition-colors duration-150";

type CheckboxProps = Omit<ComponentPropsWithoutRef<typeof Radix.Root>, "onCheckedChange" | "checked" | "defaultChecked"> & {
    label?: string;
    checked?: boolean;
    defaultChecked?: boolean;
    onCheckedChange?: (checked: boolean) => void;
};

/** shadcn's Checkbox: Radix for the state, keyboard and ARIA; our look, with an optional label beside it. */
const Checkbox = forwardRef<HTMLButtonElement, CheckboxProps>(({ className, label, onCheckedChange, ...props }, ref) => (
    <div className="flex items-center gap-2.5">
        <Radix.Root
            ref={ref}
            onCheckedChange={(state) => onCheckedChange?.(state === true)}
            className={cn(
                BOX,
                "peer cursor-pointer border-border bg-background text-background outline-none hover:border-foreground/60 focus-visible:border-foreground disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-foreground data-[state=checked]:bg-foreground",
                className
            )}
            {...props}
        >
            <Radix.Indicator>
                <IoCheckmark size={13} aria-hidden="true" />
            </Radix.Indicator>
        </Radix.Root>
        {label && (
            <label
                htmlFor={props.id}
                className="cursor-pointer select-none text-sm font-medium leading-none text-foreground peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
            >
                {label}
            </label>
        )}
    </div>
));
Checkbox.displayName = "Checkbox";

/** The checkbox look without a control, for rows whose container already carries the selected state (listbox options). */
export function CheckboxIndicator({ checked, indeterminate }: { checked: boolean; indeterminate?: boolean }) {
    const on = checked || indeterminate;
    return (
        <span aria-hidden="true" className={cn(BOX, on ? "border-foreground bg-foreground text-background" : "border-border bg-background")}>
            {indeterminate ? <span className="h-0.5 w-2 rounded-full bg-background" /> : checked && <IoCheckmark size={13} />}
        </span>
    );
}

export default Checkbox;
