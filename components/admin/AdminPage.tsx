import type { ComponentProps, ReactNode } from "react";

import { AdminFilterBarSkeleton } from "@/components/admin/AdminFilterBar";
import { StatCardSkeleton, StatGrid } from "@/components/ui/StatCard";

type Columns = ComponentProps<typeof StatGrid>["columns"];

/**
 * Every admin page has the same shape: metric cards, then the toolbar row
 * (tabs or filters left, search and actions far right), then the content.
 */
export default function AdminPage({ stats, toolbar, children }: { stats?: ReactNode; toolbar?: ReactNode; children: ReactNode }) {
    return (
        <div className="w-full space-y-6">
            {stats}
            {toolbar}
            {children}
        </div>
    );
}

type SkeletonProps = {
    label: string;
    stats?: { count: number; columns: Columns; subtext?: boolean };
    toolbar?: ComponentProps<typeof AdminFilterBarSkeleton>;
    children: ReactNode;
};

/** Loading state with the same shape as AdminPage, so nothing moves when the data arrives. */
export function AdminPageSkeleton({ label, stats, toolbar, children }: SkeletonProps) {
    return (
        <div className="w-full space-y-6" aria-label={label}>
            {stats && (
                <StatGrid columns={stats.columns}>
                    {Array.from({ length: stats.count }).map((_, index) => (
                        <StatCardSkeleton key={index} subtext={stats.subtext} />
                    ))}
                </StatGrid>
            )}
            {toolbar && <AdminFilterBarSkeleton {...toolbar} />}
            {children}
        </div>
    );
}
