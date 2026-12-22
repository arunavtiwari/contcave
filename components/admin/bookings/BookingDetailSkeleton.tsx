import type { ReactNode } from "react";

import type { AdminBookingRow } from "@/app/actions/adminBookingActions";
import { formatDateTimeRange } from "@/components/admin/bookings/bookingDetailFormat";
import { bookingStatus, CompactPill } from "@/components/admin/bookings/shared";
import Skeleton from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";

function SkeletonDetailSection({
  fields,
  columns,
  children,
}: {
  fields?: number;
  columns?: string;
  children?: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-background p-4 sm:p-5">
      <Skeleton className="h-4 w-40 rounded-md" />
      <div className="mt-3">
        {children ?? (
          <div className={cn("grid gap-3", columns)}>
            {Array.from({ length: fields ?? 4 }).map((_, i) => (
              <div key={i} className="space-y-1.5">
                <Skeleton className="h-2.5 w-24 rounded" />
                <Skeleton className="h-4 w-full rounded" />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export default function BookingDetailSkeleton({ booking }: { booking: AdminBookingRow }) {
  const status = bookingStatus(booking);

  return (
    <div className="space-y-4" aria-label="Loading booking details">
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="font-mono text-xs text-muted-foreground">{booking.bookingId}</div>
          <div className="mt-1 truncate text-lg font-semibold text-foreground">{booking.studioName}</div>
          <div className="mt-1 text-sm text-muted-foreground">{formatDateTimeRange(booking)}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <CompactPill label={status.label} variant={status.variant} />
          <Skeleton className="h-5 w-20 rounded-full" />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, section) => (
          <SkeletonDetailSection key={section} fields={4} columns="sm:grid-cols-2" />
        ))}
      </div>

      <SkeletonDetailSection fields={3} columns="sm:grid-cols-3" />

      <SkeletonDetailSection>
        <Skeleton className="h-24 w-full rounded-lg" />
      </SkeletonDetailSection>

      <SkeletonDetailSection>
        <div className="grid gap-4 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-2.5 w-16 rounded" />
              <Skeleton className="h-20 w-full rounded-lg" />
            </div>
          ))}
        </div>
      </SkeletonDetailSection>

      <SkeletonDetailSection>
        <Skeleton className="h-28 w-full rounded-lg" />
      </SkeletonDetailSection>
    </div>
  );
}
