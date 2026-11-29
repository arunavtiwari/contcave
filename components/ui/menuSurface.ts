import { cva, type VariantProps } from "class-variance-authority";

export const MENU_OFFSET = 12;

export const menuSurface = cva(
  "z-100002 overflow-hidden text-sm data-[state=open]:animate-menu-in data-[state=closed]:animate-menu-out",
  {
    variants: {
      surface: {
        glass: "rounded-2xl border border-neutral-300 bg-background/70 backdrop-blur-lg",
        solid: "rounded-2xl border border-border bg-background py-1",
        card: "flex flex-col gap-0.5 rounded-xl border border-border bg-background/95 p-1 backdrop-blur-xl",
      },
    },
    defaultVariants: { surface: "glass" },
  }
);

export type MenuSurfaceProps = VariantProps<typeof menuSurface>;
