import Skeleton from "@/components/ui/Skeleton";

export default function StudioOverviewSkeleton() {
  return (
    <div
      className="rounded-xl border border-border bg-background p-3.5 space-y-3"
      aria-label="Loading studio details"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-44 rounded-md" />
          <Skeleton className="h-3 w-60 rounded" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-5 w-20 rounded-full" />
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      </div>

      <div className="grid gap-3 pt-2 border-t border-border/70 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="space-y-1.5">
            <Skeleton className="h-2.5 w-16 rounded" />
            <Skeleton className="h-3.5 w-full rounded" />
          </div>
        ))}
      </div>

      <div className="space-y-1.5 border-t border-border/70 pt-2">
        <Skeleton className="h-3 w-40 rounded" />
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-5 w-24 rounded-md" />
          ))}
        </div>
      </div>
    </div>
  );
}
