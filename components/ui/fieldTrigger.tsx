import { cva, type VariantProps } from "class-variance-authority";
import { FiChevronDown } from "react-icons/fi";

import { cn } from "@/lib/utils";

/** The closed state of every picker (Select, Combobox, MultiCombobox), sized like `Input`. */
export const fieldTrigger = cva(
  "group flex w-full items-center justify-between gap-2 border bg-background text-left text-foreground outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      size: {
        xs: "h-8 rounded-lg px-2 text-xs",
        sm: "h-10 rounded-xl px-3.5 text-base sm:text-sm",
        md: "h-11 rounded-xl px-3.5 text-base sm:text-sm",
      },
      error: {
        true: "border-destructive",
        false: "border-border hover:border-foreground/40 focus-visible:border-foreground aria-expanded:border-foreground",
      },
    },
    defaultVariants: { size: "sm", error: false },
  }
);

export type FieldTriggerSize = NonNullable<VariantProps<typeof fieldTrigger>["size"]>;

export function FieldChevron({ size }: { size?: FieldTriggerSize }) {
  return (
    <FiChevronDown
      size={size === "xs" ? 12 : 15}
      aria-hidden="true"
      className={cn(
        "shrink-0 text-muted-foreground transition-transform duration-200",
        "group-aria-expanded:rotate-180 group-aria-expanded:text-foreground"
      )}
    />
  );
}
