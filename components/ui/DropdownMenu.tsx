"use client";

import * as Radix from "@radix-ui/react-dropdown-menu";
import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import type { IconType } from "react-icons";
import { FiCheck } from "react-icons/fi";

import { MENU_OFFSET, menuSurface } from "@/components/ui/menuSurface";
import { cn } from "@/lib/utils";

export function DropdownMenu(props: ComponentProps<typeof Radix.Root>) {
  return <Radix.Root modal={false} {...props} />;
}

export const DropdownMenuTrigger = Radix.Trigger;
export const DropdownMenuRadioGroup = Radix.RadioGroup;

type ContentProps = ComponentProps<typeof Radix.Content>;

export function DropdownMenuContent({ className, align = "end", sideOffset = MENU_OFFSET, ...props }: ContentProps) {
  return (
    <Radix.Portal>
      <Radix.Content align={align} sideOffset={sideOffset} className={cn(menuSurface, "min-w-32 p-1", className)} {...props} />
    </Radix.Portal>
  );
}

export function DropdownMenuSeparator({ className }: { className?: string }) {
  return <Radix.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} />;
}

const itemVariants = cva(
  "relative flex w-full cursor-pointer select-none items-center gap-2 rounded-lg px-2 py-1.5 text-left font-medium outline-none transition-colors pointer-coarse:min-h-11",
  {
    variants: {
      size: {
        lg: "gap-3 px-3 py-2.5 text-[15px]",
        md: "text-sm",
        sm: "text-xs",
      },
      tone: {
        default: "text-foreground data-highlighted:bg-muted [&_svg]:text-muted-foreground",
        destructive: "text-danger-text data-highlighted:bg-destructive/10",
      },
    },
    defaultVariants: { size: "md", tone: "default" },
  }
);

type ItemProps = VariantProps<typeof itemVariants> & {
  label: string;
  icon?: IconType;
  href?: string;
  onSelect?: () => void;
};

export function DropdownMenuItem({ label, icon: Icon, href, onSelect, size, tone }: ItemProps) {
  const content = (
    <>
      {Icon && <Icon size={size === "sm" ? 14 : size === "lg" ? 18 : 16} aria-hidden="true" className="shrink-0" />}
      <span className="leading-5">{label}</span>
    </>
  );

  return (
    <Radix.Item asChild onSelect={onSelect} className={cn(itemVariants({ size, tone }))}>
      {href?.startsWith("/api/") ? <a href={href}>{content}</a> : href ? <Link href={href}>{content}</Link> : <button type="button">{content}</button>}
    </Radix.Item>
  );
}

type RadioItemProps = {
  value: string;
  label: string;
  hint?: ReactNode;
};

export function DropdownMenuRadioItem({ value, label, hint }: RadioItemProps) {
  return (
    <Radix.RadioItem
      value={value}
      className="group relative flex w-full cursor-pointer select-none items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-foreground outline-none transition-colors pointer-coarse:min-h-11 data-highlighted:bg-muted"
    >
      <FiCheck size={15} aria-hidden="true" className="shrink-0 opacity-0 group-data-[state=checked]:opacity-100" />
      <span className="min-w-0 flex-1">
        <span className="block group-data-[state=checked]:font-semibold">{label}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </Radix.RadioItem>
  );
}
