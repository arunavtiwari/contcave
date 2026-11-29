import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import { FiSearch } from "react-icons/fi";

import Heading from "@/components/ui/Heading";
import { cn } from "@/lib/utils";

type EmptyStateProps = {
  title?: string;
  subtitle?: string;
  icon?: IconType;
  action?: ReactNode;
  size?: "page" | "panel";
};

export default function EmptyState({
  title = "Nothing here yet",
  subtitle,
  icon: Icon = FiSearch,
  action,
  size = "page",
}: EmptyStateProps) {
  const isPanel = size === "panel";

  return (
    <div
      className={cn(
        "flex animate-menu-in flex-col items-center justify-center px-6 text-center",
        isPanel ? "h-full py-10" : "h-[60vh]"
      )}
    >
      <div
        className={cn(
          "flex items-center justify-center rounded-2xl border border-border bg-background",
          isPanel ? "mb-4 size-12" : "mb-6 size-16"
        )}
      >
        <Icon aria-hidden="true" className={cn("text-muted-foreground", isPanel ? "size-6" : "size-8")} />
      </div>
      <Heading
        center
        title={title}
        subtitle={subtitle}
        variant={isPanel ? "h5" : "h3"}
        subtitleClassName={isPanel ? "max-w-xs text-sm" : undefined}
      />
      {action && <div className="mt-8">{action}</div>}
    </div>
  );
}
