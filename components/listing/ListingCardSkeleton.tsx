import Skeleton from "@/components/ui/Skeleton";

interface ListingCardSkeletonProps {
  hideActions?: boolean;
  isReservation?: boolean;
  isHost?: boolean;
}

export default function ListingCardSkeleton({
  hideActions,
  isReservation = false,
  isHost = false,
}: ListingCardSkeletonProps) {
  return (
    <div className="flex flex-col w-full">
      <div className="relative mb-3 overflow-hidden rounded-2xl aspect-4/3 bg-neutral-100 border border-foreground/5">
        <Skeleton className="w-full h-full rounded-none" />

        {isReservation && (
          <div className="absolute left-3 top-3 z-20">
            <Skeleton className="h-6 w-20 rounded-full opacity-80" />
          </div>
        )}

        <div className="absolute bottom-3 right-3 z-20">
          <Skeleton className="h-7.5 w-16 rounded-full opacity-80" />
        </div>
      </div>

      <div className="px-1 pt-1 pb-1">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Skeleton className="h-5 w-16 rounded-full" />
            <Skeleton className="h-5 w-12 rounded-full" />
          </div>

          <div className="mt-2 shrink-0">
            <Skeleton className="h-3.5 w-16 rounded-md opacity-60" />
          </div>
        </div>

        <div className="mt-2.5 min-h-9">
          <Skeleton className="h-4 w-3/4 rounded-md" />
          <Skeleton className="h-4 w-1/2 rounded-md mt-1" />
        </div>

        {!hideActions && (
          <div className="flex mt-3 gap-2">
            {isReservation && (
              <Skeleton className="h-9 w-9 rounded-xl shrink-0" />
            )}
            <div className="flex gap-2 flex-1">
              <Skeleton className="h-9 flex-1 rounded-xl" />
              {(isReservation || !hideActions) && <Skeleton className="h-9 flex-1 rounded-xl" />}
              {isReservation && isHost && <Skeleton className="h-9 flex-1 rounded-xl" />}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
