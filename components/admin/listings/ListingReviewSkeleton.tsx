import Skeleton from "@/components/ui/Skeleton";

export default function ListingReviewSkeleton() {
    return (
        <div className="space-y-8" aria-label="Loading listing review">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.1fr_0.9fr]">
                <div className="space-y-4">
                    <Skeleton className="aspect-video w-full rounded-xl" />
                    <div className="grid grid-cols-4 gap-2">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <Skeleton key={i} className="aspect-square w-full rounded-xl" />
                        ))}
                    </div>
                </div>
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                        {Array.from({ length: 3 }).map((_, i) => (
                            <Skeleton key={i} className="h-6 w-24 rounded-full" />
                        ))}
                    </div>
                    <div className="space-y-2">
                        <Skeleton className="h-8 w-3/4 rounded-lg" />
                        <Skeleton className="h-4 w-40 rounded" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <div key={i} className="space-y-1.5">
                                <Skeleton className="h-2.5 w-20 rounded" />
                                <Skeleton className="h-4 w-28 rounded" />
                            </div>
                        ))}
                    </div>
                    <Skeleton className="h-14 w-full rounded-xl" />
                </div>
            </div>

            {[3, 2, 4, 0, 3, 3, 2].map((fields, section) => (
                <div key={section} className="space-y-3">
                    <Skeleton className="h-4 w-36 rounded-md" />
                    {fields === 0 ? (
                        <div className="flex flex-wrap gap-2">
                            {Array.from({ length: 8 }).map((_, i) => (
                                <Skeleton key={i} className="h-6 w-20 rounded-full" />
                            ))}
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                            {Array.from({ length: fields }).map((_, i) => (
                                <div key={i} className="space-y-1.5">
                                    <Skeleton className="h-2.5 w-24 rounded" />
                                    <Skeleton className="h-4 w-full rounded" />
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
}
