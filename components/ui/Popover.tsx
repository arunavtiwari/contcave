"use client";

import * as Radix from "@radix-ui/react-popover";
import type { ComponentProps } from "react";

import { MENU_OFFSET, menuSurface } from "@/components/ui/menuSurface";
import { cn } from "@/lib/utils";

export const Popover = Radix.Root;
export const PopoverTrigger = Radix.Trigger;
export const PopoverAnchor = Radix.Anchor;

type ContentProps = ComponentProps<typeof Radix.Content>;

export function PopoverContent({ className, align = "end", sideOffset = MENU_OFFSET, ...props }: ContentProps) {
  return (
    <Radix.Portal>
      <Radix.Content align={align} sideOffset={sideOffset} className={cn(menuSurface, className)} {...props} />
    </Radix.Portal>
  );
}
