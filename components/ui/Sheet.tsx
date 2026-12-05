"use client";

import type { ComponentProps } from "react";

import Dialog, { DialogTitle } from "@/components/ui/Dialog";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import { cn } from "@/lib/utils";

export const SheetTitle = DialogTitle;

export const SHEET_MOTION = "data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out";

export const SHEET_FULL_HEIGHT = "top-(--vv-top,0px)";

export default function Sheet({ className, overlayClassName, open, ...props }: ComponentProps<typeof Dialog>) {
  useKeyboardInset(open);
  return (
    <Dialog
      open={open}
      overlayClassName={cn("bg-foreground/40 backdrop-blur-none", overlayClassName)}
      className={cn(
        "inset-x-0 bottom-(--vv-bottom,0px) left-0 top-[calc(var(--vv-top,0px)+4rem)] flex translate-x-0 translate-y-0 flex-col overflow-hidden rounded-t-[22px] bg-background",
        SHEET_MOTION,
        className
      )}
      {...props}
    />
  );
}
