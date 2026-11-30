import { cva } from "class-variance-authority";

export const FLOATING_BUTTON_SIZE = 44;

export const floatingButton = cva(
  "inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border transition-colors focus-visible:outline-none",
  {
    variants: {
      tone: {
        dark: "border-foreground bg-foreground text-background hover:border-neutral-800 hover:bg-neutral-800 focus-visible:border-neutral-500",
        whatsapp: "border-whatsapp bg-whatsapp text-white hover:bg-whatsapp-hover focus-visible:border-foreground",
      },
    },
    defaultVariants: { tone: "dark" },
  }
);
