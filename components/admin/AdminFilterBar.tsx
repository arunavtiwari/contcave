import type { ReactNode } from "react";

import Skeleton from "@/components/ui/Skeleton";
import { tabListClass } from "@/components/ui/TabPill";
import { cn } from "@/lib/utils";

export const toolbarGroupClass = "flex flex-wrap items-center gap-3";

/** The admin toolbar row: tabs or filters on the left, search and page actions on the far right. */
export default function AdminFilterBar({ tabs, children }: { tabs?: ReactNode; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
            {tabs}
            <div className="flex flex-wrap gap-3 max-sm:[&>*]:grow max-sm:[&>:is(form,.w-full)]:order-first max-sm:[&>:is(form,.w-full)]:basis-full sm:flex-nowrap sm:items-center sm:justify-end lg:ml-auto">{children}</div>
        </div>
    );
}

const controlSkeletons = (widths: string[]) =>
    widths.map((width, index) => <Skeleton key={index} className={cn("h-10 rounded-lg", width)} />);

const tabsSkeleton = (count: number, key?: number) => (
    <div key={key} className={tabListClass}>
        {Array.from({ length: count }).map((_, index) => (
            <Skeleton key={index} className="h-11 w-20 rounded-lg sm:h-8" />
        ))}
    </div>
);

/** Loading state that matches AdminFilterBar exactly: `tabs` tab pills (one count per tab group) or `filters` widths on the left, `controls` widths on the right. */
export function AdminFilterBarSkeleton({ tabs = 0, filters = [], controls }: { tabs?: number | number[]; filters?: string[]; controls: string[] }) {
    const leading =
        Array.isArray(tabs) ? (
            <div className={toolbarGroupClass}>{tabs.map((count, index) => tabsSkeleton(count, index))}</div>
        ) : tabs > 0 ? (
            tabsSkeleton(tabs)
        ) : filters.length > 0 ? (
            <div className={toolbarGroupClass}>{controlSkeletons(filters)}</div>
        ) : undefined;

    return <AdminFilterBar tabs={leading}>{controlSkeletons(controls)}</AdminFilterBar>;
}
