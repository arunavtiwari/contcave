"use client";

import * as Radix from "@radix-ui/react-tooltip";
import { type ReactNode, useRef, useState } from "react";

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
  /** For purely informational triggers (an info icon): a tap toggles the tooltip on touch screens. */
  openOnTap?: boolean;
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
  openOnTap = false,
}: TooltipProps) {
  const [open, setOpen] = useState(false);
  const tapped = useRef(false);

  if (disabled || !content) return <>{children}</>;

  const tapHandlers = openOnTap
    ? {
        onPointerDown: (event: React.PointerEvent) => {
          tapped.current = event.pointerType === "touch";
          if (!tapped.current) return;
          event.preventDefault();
          setOpen((isOpen) => !isOpen);
        },
        onClick: (event: React.MouseEvent) => {
          if (tapped.current) event.preventDefault();
        },
      }
    : {};

  return (
    <Radix.Provider delayDuration={delayDuration}>
      <Radix.Root open={open} onOpenChange={setOpen}>
        <Radix.Trigger asChild {...tapHandlers}>{children}</Radix.Trigger>
        <Radix.Portal>
          <Radix.Content
            side={side}
            align={align}
            sideOffset={sideOffset}
            collisionPadding={8}
            className={cn(
              "z-100003 w-fit max-w-xs select-none rounded-xl border border-border bg-background px-3 py-2 text-xs text-balance text-foreground data-[state=closed]:animate-menu-out data-[state=delayed-open]:animate-menu-in data-[state=instant-open]:animate-menu-in",
              className
            )}
          >
            {content}
            <Radix.Arrow className="z-100003 size-3 translate-y-[calc(-50%_-_1px)] rotate-45 rounded-br-[2px] border-r border-b border-border bg-background fill-background" />
          </Radix.Content>
        </Radix.Portal>
      </Radix.Root>
    </Radix.Provider>
  );
}
