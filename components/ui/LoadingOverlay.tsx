"use client";

import Dialog, { DialogTitle } from "@/components/ui/Dialog";
import Spinner from "@/components/ui/Spinner";

const keepOpen = () => {};
const preventDismiss = (event: Event) => event.preventDefault();

export default function LoadingOverlay({ title, description }: { title: string; description?: string }) {
  return (
    <Dialog
      open
      onOpenChange={keepOpen}
      modalOnly
      onEscapeKeyDown={preventDismiss}
      aria-busy="true"
      overlayClassName="backdrop-blur-sm"
      className="flex w-[calc(100%-2rem)] max-w-sm flex-col items-center gap-6 rounded-2xl border border-border bg-background px-10 py-12 text-center"
    >
      <Spinner size="lg" />
      <div role="status" aria-live="polite">
        <DialogTitle className="text-xl font-semibold text-foreground">{title}</DialogTitle>
        {description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}
      </div>
    </Dialog>
  );
}
