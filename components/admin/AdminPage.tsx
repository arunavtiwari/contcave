import type { ComponentProps, ReactNode } from "react";

import { AdminFilterBarSkeleton } from "@/components/admin/AdminFilterBar";
import { StatCardSkeleton, StatGrid } from "@/components/ui/StatCard";
import { TableFillHeight } from "@/components/ui/Table";

type Columns = ComponentProps<typeof StatGrid>["columns"];

function PageFrame({ label, stats, toolbar, children }: { label?: string; stats?: ReactNode; toolbar?: ReactNode; children: ReactNode }) {
    return (
        <div className="flex min-h-0 w-full flex-1 flex-col gap-6" aria-label={label}>
            {stats}
            {toolbar}
            <div className="flex min-h-0 flex-1 flex-col gap-6">
                <TableFillHeight>{children}</TableFillHeight>
            </div>
        </div>
    );
}

/**
 * Every admin page has the same shape: metric cards, then the toolbar row
 * (tabs or filters left, search and actions far right), then the content,
 * whose table fills the rest of the viewport.
 */
export default function AdminPage({ stats, toolbar, children }: { stats?: ReactNode; toolbar?: ReactNode; children: ReactNode }) {
    return (
        <PageFrame stats={stats} toolbar={toolbar}>
            {children}
        </PageFrame>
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
        <PageFrame
            label={label}
            stats={
                stats && (
                    <StatGrid columns={stats.columns}>
                        {Array.from({ length: stats.count }).map((_, index) => (
                            <StatCardSkeleton key={index} subtext={stats.subtext} />
                        ))}
                    </StatGrid>
                )
            }
            toolbar={toolbar && <AdminFilterBarSkeleton {...toolbar} />}
        >
            {children}
        </PageFrame>
    );
}
