"use client";

import { motion } from "framer-motion";
import type { ComponentType } from "react";

import { cn } from "@/lib/utils";

export type TabIcon = ComponentType<{ className?: string; size?: number }>;

export const tabListClass = "inline-flex w-fit max-w-full overflow-x-auto [scrollbar-width:none] flex-nowrap items-center gap-1 rounded-full border border-border bg-muted/40 p-1 select-none";

const POINTER_FOCUS_ATTRIBUTE = "data-pointer-focus";

export function pointerFocusHandlers<T extends HTMLElement>(handlers: {
  onPointerDown?: React.PointerEventHandler<T>;
  onBlur?: React.FocusEventHandler<T>;
} = {}) {
  return {
    onPointerDown: (event: React.PointerEvent<T>) => {
      event.currentTarget.setAttribute(POINTER_FOCUS_ATTRIBUTE, "");
      handlers.onPointerDown?.(event);
    },
    onBlur: (event: React.FocusEvent<T>) => {
      event.currentTarget.removeAttribute(POINTER_FOCUS_ATTRIBUTE);
      handlers.onBlur?.(event);
    },
  };
}

export const tabItemClass = (isActive: boolean) =>
  cn(
    "relative inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-transparent px-3.5 py-1.5 text-xs font-medium max-md:text-sm transition-colors sm:min-h-8 focus-visible:outline-none [&:focus-visible:not([data-pointer-focus])]:border-foreground disabled:pointer-events-none disabled:opacity-50 active:transform-none!",
    isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground"
  );

function revealInTabList(indicator: HTMLElement | null) {
  const tab = indicator?.parentElement;
  const list = tab?.parentElement;
  if (!tab || !list) return;
  const tabRect = tab.getBoundingClientRect();
  const listRect = list.getBoundingClientRect();
  if (tabRect.left < listRect.left) list.scrollLeft -= listRect.left - tabRect.left;
  else if (tabRect.right > listRect.right) list.scrollLeft += tabRect.right - listRect.right;
}

export function TabPill({
  isActive,
  layoutId,
  icon: Icon,
  count,
  children,
}: {
  isActive: boolean;
  layoutId: string;
  icon?: TabIcon;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <>
      {isActive && (
        <motion.span
          ref={revealInTabList}
          layoutId={layoutId}
          className="absolute inset-0 rounded-full border border-border/80 bg-background"
          transition={{ type: "spring", bounce: 0, duration: 0.3 }}
        />
      )}
      <span className="relative z-10 inline-flex items-center gap-1.5">
        {Icon && <Icon size={14} className="shrink-0" />}
        <span>{children}</span>
        {typeof count === "number" && (
          <span
            className={cn(
              "rounded-full px-1.5 text-[10px] font-medium tabular-nums transition-colors",
              isActive ? "bg-muted text-foreground" : "bg-background/80 text-muted-foreground"
            )}
          >
            {count}
          </span>
        )}
      </span>
    </>
  );
}
