import type { ReactNode } from "react";

import Skeleton from "@/components/ui/Skeleton";
import { tabListClass } from "@/components/ui/TabPill";
import { cn } from "@/lib/utils";

/** The admin toolbar row: tabs or filters on the left, search and page actions on the far right. */
export default function AdminFilterBar({ tabs, children }: { tabs?: ReactNode; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
            {tabs}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:ml-auto">{children}</div>
        </div>
    );
}

const controlSkeletons = (widths: string[]) =>
    widths.map((width, index) => <Skeleton key={index} className={cn("h-10 rounded-lg", width)} />);

/** Loading state that matches AdminFilterBar exactly: `tabs` tab pills or `filters` widths on the left, `controls` widths on the right. */
export function AdminFilterBarSkeleton({ tabs = 0, filters = [], controls }: { tabs?: number; filters?: string[]; controls: string[] }) {
    const leading =
        tabs > 0 ? (
            <div className={tabListClass}>
                {Array.from({ length: tabs }).map((_, index) => (
                    <Skeleton key={index} className="h-11 w-20 rounded-lg sm:h-8" />
                ))}
            </div>
        ) : filters.length > 0 ? (
            <div className="flex flex-wrap items-center gap-3">{controlSkeletons(filters)}</div>
        ) : undefined;

    return <AdminFilterBar tabs={leading}>{controlSkeletons(controls)}</AdminFilterBar>;
}
