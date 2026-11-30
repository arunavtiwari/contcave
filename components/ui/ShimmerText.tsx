import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Muted text with a light sweeping across it, for "working on it" states such as AI replies. */
export default function ShimmerText({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "animate-text-shimmer bg-[linear-gradient(90deg,var(--color-muted-foreground)_40%,var(--color-foreground)_50%,var(--color-muted-foreground)_60%)] bg-size-[200%_100%] bg-clip-text text-transparent",
        className
      )}
    >
      {children}
    </span>
  );
}
