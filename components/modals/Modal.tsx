"use client";

import type React from "react";
import { IoMdCloseCircle } from "react-icons/io";

import Button from "@/components/ui/Button";
import Dialog, { DialogTitle } from "@/components/ui/Dialog";
import Heading from "@/components/ui/Heading";
import { SHEET_MOTION } from "@/components/ui/Sheet";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import { cn } from "@/lib/utils";

type Props = {
  isOpen?: boolean;
  onCloseAction: () => void;
  onSubmitAction?: () => void;
  title: string;
  body?: React.ReactElement;
  footer?: React.ReactElement;
  actionLabel?: string;
  disabled?: boolean;
  customWidth?: string;
  customHeight?: string;
  secondaryActionAction?: () => void;
  secondaryActionLabel?: string;
  nestedModal?: boolean;
  isLoading?: boolean;
  primaryActionVariant?: "default" | "outline" | "success" | "destructive" | "ghost" | "secondary";
  actionDisabled?: boolean;
  testId?: string;
  bodyRef?: React.RefObject<HTMLDivElement | null>;
};

function Modal({
  isOpen = false,
  onCloseAction,
  onSubmitAction,
  title,
  body,
  footer,
  actionLabel = "",
  disabled,
  customWidth,
  customHeight,
  secondaryActionAction,
  secondaryActionLabel,
  nestedModal,
  isLoading,
  primaryActionVariant = "default",
  actionDisabled,
  testId,
  bodyRef,
}: Props) {
  const close = () => {
    if (!disabled) onCloseAction();
  };
  const hasPrimary = Boolean(actionLabel);
  const hasSecondary = Boolean(secondaryActionAction && secondaryActionLabel);
  useKeyboardInset(isOpen);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => !open && close()}
      modalOnly
      data-testid={testId}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        (event.currentTarget as HTMLElement).focus({ preventScroll: true });
      }}
      overlayClassName={cn(
        nestedModal ? "bg-foreground/20 backdrop-blur-sm" : "bg-foreground/60",
        !nestedModal && isLoading && "backdrop-blur-md"
      )}
      className={cn(
        "flex flex-col overflow-hidden bg-background",
        "inset-x-0 bottom-(--vv-bottom,0px) top-auto w-full max-h-[90dvh] translate-x-0 translate-y-0 rounded-t-2xl border-t border-border/80 pb-[env(safe-area-inset-bottom)]",
        SHEET_MOTION,
        "md:right-auto md:bottom-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:w-[calc(100%-2rem)] md:rounded-2xl md:border md:pb-0",
        "md:data-[state=open]:animate-menu-in md:data-[state=closed]:animate-menu-out",
        customWidth || "md:w-4/6 md:max-w-2xl lg:w-3/6 xl:w-2/5",
        customHeight,
        "max-md:w-full max-md:max-w-none max-md:max-h-[calc(92dvh-var(--vv-top,0px)-var(--vv-bottom,0px))]"
      )}
    >
            <div className="relative flex shrink-0 items-center justify-between bg-background p-5">
              <DialogTitle asChild>
                <div>
                  <Heading title={title} variant="h5" as="h2" />
                </div>
              </DialogTitle>
              <Button
                onClick={close}
                icon={IoMdCloseCircle}
                variant="ghost"
                rounded
                size="lg"
                aria-label="Close dialog"
                className="-my-2.5 -mr-2.5 size-11 opacity-80 hover:bg-transparent hover:opacity-100 sm:-my-1.5 sm:-mr-1.5 sm:size-9"
              />
            </div>

            <div ref={bodyRef} className="flex-1 overflow-y-auto px-5 pb-5 pt-2">
              {body}
            </div>

            {(hasSecondary || hasPrimary) && (
              <div className="flex shrink-0 flex-row items-center justify-end gap-3 border-t border-border/40 bg-muted/10 px-5 py-4">
                {hasSecondary && (
                  <Button
                    outline
                    disabled={disabled}
                    label={secondaryActionLabel}
                    onClick={() => !disabled && secondaryActionAction?.()}
                    rounded
                    data-testid={testId ? `${testId}-secondary-action` : undefined}
                  />
                )}
                {hasPrimary && (
                  <Button
                    disabled={disabled || actionDisabled}
                    label={actionLabel}
                    onClick={() => !disabled && onSubmitAction?.()}
                    loading={isLoading}
                    variant={primaryActionVariant}
                    rounded
                    data-testid={testId ? `${testId}-primary-action` : undefined}
                  />
                )}
              </div>
            )}

      {footer && <div className="shrink-0 px-5 pb-5">{footer}</div>}
    </Dialog>
  );
}

export default Modal;
