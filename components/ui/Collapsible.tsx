"use client";

import * as Radix from "@radix-ui/react-collapsible";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export const Collapsible = Radix.Root;

export function CollapsibleTrigger({ className, ...props }: ComponentProps<typeof Radix.Trigger>) {
  return (
    <Radix.Trigger
      className={cn("group cursor-pointer border border-transparent outline-none transition-colors focus-visible:border-foreground", className)}
      {...props}
    />
  );
}

export function CollapsibleContent({ className, ...props }: ComponentProps<typeof Radix.Content>) {
  return <Radix.Content className={cn("overflow-hidden data-[state=open]:animate-disclosure-in", className)} {...props} />;
}
