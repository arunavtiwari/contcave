"use client";

import * as Radix from "@radix-ui/react-tooltip";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

const DEFAULT_DELAY_MS = 150;

type TooltipProps = {
  children: ReactNode;
  content?: ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  delayDuration?: number;
  className?: string;
  disabled?: boolean;
};

export default function Tooltip({
  children,
  content,
  side = "top",
  align = "center",
  sideOffset = 4,
  delayDuration = DEFAULT_DELAY_MS,
  className,
  disabled = false,
}: TooltipProps) {
  if (disabled || !content) return <>{children}</>;

  return (
    <Radix.Provider delayDuration={delayDuration}>
      <Radix.Root>
        <Radix.Trigger asChild>{children}</Radix.Trigger>
        <Radix.Portal>
          <Radix.Content
            side={side}
            align={align}
            sideOffset={sideOffset}
            collisionPadding={8}
            className={cn(
              "z-100003 w-fit max-w-xs select-none rounded-md bg-foreground px-3 py-1.5 text-xs text-balance text-background data-[state=closed]:animate-menu-out data-[state=delayed-open]:animate-menu-in data-[state=instant-open]:animate-menu-in",
              className
            )}
          >
            {content}
            <Radix.Arrow className="z-100003 size-2.5 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground" />
          </Radix.Content>
        </Radix.Portal>
      </Radix.Root>
    </Radix.Provider>
  );
}
