"use client";

import { useSearchParams } from "next/navigation";

import { ManageTimingsTabSkeleton } from "@/components/property/ManageTimingsTab";
import { SyncCalendarTabSkeleton } from "@/components/property/SyncCalendarTab";
import Skeleton from "@/components/ui/Skeleton";

function PropertyFormSkeleton() {
    return (
        <div className="flex flex-col gap-6 w-full">
            <Skeleton className="h-8 w-40" />
            {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="flex flex-col sm:flex-row gap-4 items-start">
                    <Skeleton className="h-5 w-32 shrink-0" />
                    <Skeleton className="h-10 w-full rounded-xl" />
                </div>
            ))}
        </div>
    );
}

export default function PropertyTabSkeleton() {
    switch (useSearchParams().get("tab")) {
        case "Sync Calendar":
            return <SyncCalendarTabSkeleton />;
        case "Manage Timings":
            return <ManageTimingsTabSkeleton />;
        default:
            return <PropertyFormSkeleton />;
    }
}
