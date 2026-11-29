"use client";

import * as Radix from "@radix-ui/react-radio-group";
import { cva } from "class-variance-authority";
import type { ReactNode } from "react";

import { toggleChipVariants } from "@/components/ui/ToggleChip";
import { cn } from "@/lib/utils";

type Layout = "list" | "cards" | "tiles" | "chips" | "segmented";

const root = cva("", {
  variants: {
    layout: {
      list: "space-y-2",
      cards: "flex w-full gap-4",
      tiles: "grid w-full grid-cols-1 gap-2",
      chips: "flex flex-wrap gap-2",
      segmented: "flex w-full gap-1 rounded-xl bg-muted p-1.5",
    },
  },
});

const item = cva(
  "cursor-pointer transition outline-none focus-visible:border-foreground disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      layout: {
        list: "flex min-h-11 w-full items-start gap-3 rounded-xl border border-border p-3 text-left data-[state=checked]:border-foreground",
        cards: "flex min-h-11 w-full flex-1 items-center justify-center gap-3 rounded-xl border border-border p-3 text-left hover:border-border/80 data-[state=checked]:border-foreground data-[state=checked]:bg-muted",
        tiles: "flex min-h-11 w-full flex-col items-start rounded-xl border border-border p-3 text-left hover:bg-muted/50 data-[state=checked]:border-foreground data-[state=checked]:bg-foreground/5",
        chips: "",
        segmented: "flex min-h-11 flex-1 flex-col items-center justify-center rounded-xl border border-transparent px-4 py-1 text-center font-medium data-[state=checked]:bg-background",
      },
    },
  }
);

interface RadioOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

type RadioGroupProps<T extends string, O extends RadioOption<T>> = {
  options: readonly O[];
  value?: T | null;
  name?: string;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  layout?: Layout;
  size?: "xs" | "sm" | "md";
  className?: string;
  itemClassName?: (option: O, checked: boolean) => string;
  renderOption?: (option: O, checked: boolean) => ReactNode;
} & (
  | { allowDeselect?: false; onChange: (value: T) => void }
  | { allowDeselect: true; onChange: (value: T | null) => void }
);

function OptionContent<T extends string>({ option, layout }: { option: RadioOption<T>; layout: Layout }) {
  if (layout === "chips") return <>{option.label}</>;
  if (layout === "segmented") {
    return (
      <>
        {option.label}
        {option.hint && <span className="block text-xs font-normal text-muted-foreground">{option.hint}</span>}
      </>
    );
  }
  if (layout === "tiles") {
    return (
      <>
        <span className="block text-sm font-semibold text-foreground">{option.label}</span>
        {option.hint && <span className="mt-0.5 block text-xs text-muted-foreground">{option.hint}</span>}
      </>
    );
  }
  return (
    <span className={cn(layout === "cards" && "text-center")}>
      <span className={cn("block font-medium text-foreground", layout === "list" && "text-sm")}>{option.label}</span>
      {option.hint && <span className="block text-sm text-muted-foreground">{option.hint}</span>}
    </span>
  );
}

export default function RadioGroup<T extends string, O extends RadioOption<T> = RadioOption<T>>({
  options,
  value,
  onChange,
  allowDeselect,
  name,
  disabled,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
  layout = "list",
  size = "sm",
  className,
  itemClassName,
  renderOption,
}: RadioGroupProps<T, O>) {
  const select = onChange as (value: T | null) => void;

  return (
    <Radix.Root
      value={value ?? null}
      onValueChange={(next) => select(next as T)}
      name={name}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
      className={cn(root({ layout }), className)}
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <Radix.Item
            key={option.value}
            value={option.value}
            onClick={allowDeselect && checked ? () => select(null) : undefined}
            className={cn(
              item({ layout }),
              layout === "chips" && toggleChipVariants({ size, selected: checked }),
              itemClassName?.(option, checked)
            )}
          >
            {layout === "list" && (
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-foreground">
                <Radix.Indicator className="size-2 rounded-full bg-foreground" />
              </span>
            )}
            {renderOption ? renderOption(option, checked) : <OptionContent option={option} layout={layout} />}
          </Radix.Item>
        );
      })}
    </Radix.Root>
  );
}
