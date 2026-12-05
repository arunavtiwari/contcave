import { cva, type VariantProps } from "class-variance-authority";
import React from "react";
import type { IconType } from "react-icons";

import Skeleton from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";

const iconTile = cva("flex size-9 shrink-0 items-center justify-center rounded-lg", {
  variants: {
    tone: {
      neutral: "bg-muted text-foreground",
      info: "bg-info/10 text-info",
      success: "bg-success/10 text-success",
      warning: "bg-warning/15 text-warning-text",
      danger: "bg-danger/10 text-danger",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export interface StatCardProps extends VariantProps<typeof iconTile> {
  label: string;
  value?: number | string | null;
  subtext?: string;
  icon: IconType;
  isLoading?: boolean;
  className?: string;
}

const CARD = "rounded-xl border border-border bg-white p-4";

/** Same box as StatCard: a 36px header row, a 24px value and, only when the card has one, a 16px supporting line. */
export function StatCardSkeleton({ subtext = false, className }: { subtext?: boolean; className?: string }) {
  return (
    <div className={cn(CARD, "select-none", className)}>
      <div className="flex items-start justify-between gap-3">
        <Skeleton className="h-5 w-24 rounded-md" />
        <Skeleton className="size-9 rounded-lg" />
      </div>
      <Skeleton className="mt-2 h-6 w-16 rounded-md" />
      {subtext && <Skeleton className="mt-2 h-4 w-28 rounded-md" />}
    </div>
  );
}

export default function StatCard({ label, value, subtext, icon: Icon, tone, isLoading = false, className }: StatCardProps) {
  if (isLoading || value === undefined || value === null) {
    return <StatCardSkeleton subtext={Boolean(subtext)} className={className} />;
  }

  return (
    <div className={cn(CARD, className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <span className={iconTile({ tone })} aria-hidden="true">
          <Icon size={18} />
        </span>
      </div>
      <p className="mt-2 text-2xl font-semibold leading-none tracking-tight text-foreground tabular-nums">{value}</p>
      {subtext ? <p className="mt-2 text-xs text-muted-foreground">{subtext}</p> : null}
    </div>
  );
}

const STAT_GRID_COLUMNS = {
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 xl:grid-cols-4",
  6: "grid-cols-2 md:grid-cols-3 xl:grid-cols-6",
} as const;

export function StatGrid({ columns = 4, children }: { columns?: keyof typeof STAT_GRID_COLUMNS; children: React.ReactNode }) {
  return <div className={cn("grid gap-3", STAT_GRID_COLUMNS[columns])}>{children}</div>;
}
