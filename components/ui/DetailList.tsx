import type { ComponentType, ReactNode } from "react";

import { cn } from "@/lib/utils";

const isEmpty = (value: ReactNode) => value === null || value === undefined || value === "" || value === false;

/** The small muted label above a value or a group of values. Sentence case, never all caps. */
export function DetailLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("text-xs font-medium text-muted-foreground", className)}>{children}</div>;
}

/** A read-only label over its value. Empty values show a muted dash. */
export function DetailItem({ label, value, className }: { label: ReactNode; value: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <DetailLabel>{label}</DetailLabel>
      <div className="mt-1 min-h-5 whitespace-pre-wrap wrap-break-word text-sm text-foreground">
        {isEmpty(value) ? <span className="text-muted-foreground">—</span> : value}
      </div>
    </div>
  );
}

type DetailRowProps = {
  label: ReactNode;
  icon?: ComponentType<{ size?: number; className?: string }>;
  children: ReactNode;
  className?: string;
};

export const EmptyValue = ({ children = "Not specified" }: { children?: ReactNode }) => (
  <span className="font-normal text-muted-foreground">{children}</span>
);

export function DetailRow({ label, icon: Icon, children, className }: DetailRowProps) {
  return (
    <div className={cn("flex items-center justify-between gap-4", className)}>
      <div className="flex shrink-0 items-center gap-3">
        {Icon && <Icon size={18} className="text-muted-foreground/60" />}
        <span className="text-sm font-medium text-muted-foreground">{label}</span>
      </div>
      <div className="min-w-0 text-right text-sm font-medium text-foreground wrap-anywhere">{children}</div>
    </div>
  );
}

type DetailSectionProps = {
  title: string;
  icon?: ComponentType<{ size?: number; className?: string }>;
  bordered?: boolean;
  children: ReactNode;
};

/** A titled group of details: a bordered card by default, or a plain group inside an already bordered surface. */
export function DetailSection({ title, icon: Icon, bordered = true, children }: DetailSectionProps) {
  return (
    <section className={cn(bordered && "rounded-xl border border-border bg-background p-4 sm:p-5")}>
      <div className="flex items-center gap-2">
        {Icon && (
          <span className="flex size-6 items-center justify-center rounded-lg bg-primary/10 text-primary" aria-hidden>
            <Icon size={14} />
          </span>
        )}
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}
