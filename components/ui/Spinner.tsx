import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const spinner = cva("inline-block shrink-0 animate-spin rounded-full", {
  variants: {
    size: {
      sm: "size-3.5 border-2",
      md: "size-5 border-2",
      lg: "size-16 border-4",
    },
    tone: {
      default: "border-muted-foreground/30 border-t-foreground",
      inverse: "border-background/30 border-t-background",
    },
  },
  defaultVariants: { size: "sm", tone: "default" },
});

export default function Spinner({ size, tone, className }: VariantProps<typeof spinner> & { className?: string }) {
  return <span aria-hidden="true" className={cn(spinner({ size, tone }), className)} />;
}
