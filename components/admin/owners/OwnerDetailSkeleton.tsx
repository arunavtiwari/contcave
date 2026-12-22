import type { ReactNode } from "react";

import Skeleton from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";

function SkeletonSection({ titleWidth, children }: { titleWidth: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-background p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <Skeleton className="h-6 w-6 rounded-lg" />
        <Skeleton className={cn("h-4 rounded-md", titleWidth)} />
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default function OwnerDetailSkeleton() {
  return (
    <div className="space-y-5" aria-label="Loading space owner profile">
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-40 rounded-md" />
            <Skeleton className="h-3 w-56 rounded-md" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-6 w-24 rounded-full" />
          <Skeleton className="h-6 w-28 rounded-full" />
        </div>
      </div>

      <SkeletonSection titleWidth="w-44">
        <div className="grid gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-2 rounded-lg border border-border bg-muted/10 p-2.5">
              <Skeleton className="h-4 w-4 shrink-0 rounded" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3 w-16 rounded" />
                <Skeleton className="h-2.5 w-12 rounded" />
              </div>
            </div>
          ))}
        </div>
      </SkeletonSection>

      <SkeletonSection titleWidth="w-40">
        <div className="grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="space-y-1.5">
              <Skeleton className="h-2.5 w-20 rounded" />
              <Skeleton className="h-4 w-full rounded" />
            </div>
          ))}
        </div>
      </SkeletonSection>

      <SkeletonSection titleWidth="w-36">
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-border bg-muted/10 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <Skeleton className="h-4 w-32 rounded" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <Skeleton className="h-3 w-24 rounded" />
              <Skeleton className="h-3 w-40 rounded" />
            </div>
          ))}
        </div>
      </SkeletonSection>
    </div>
  );
}
