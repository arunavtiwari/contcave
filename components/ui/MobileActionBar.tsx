import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export const MOBILE_BAR_BUTTON = "max-md:h-12 max-md:rounded-full max-md:text-base";

export default function MobileActionBar({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      data-mobile-action-bar
      className={cn(
        className,
        "max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-60 max-md:m-0 max-md:flex max-md:h-[calc(5rem+env(safe-area-inset-bottom))] max-md:max-w-none max-md:flex-row max-md:items-center max-md:gap-3 max-md:border-t max-md:border-border max-md:bg-background max-md:px-6 max-md:pt-0 max-md:pb-[env(safe-area-inset-bottom)] max-md:*:flex-1"
      )}
    >
      {children}
    </div>
  );
}
