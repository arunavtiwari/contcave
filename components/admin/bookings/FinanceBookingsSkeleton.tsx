import { OWNER_ROW_LAYOUT } from "@/components/admin/bookings/financeLayout";
import Skeleton from "@/components/ui/Skeleton";
import { TablePagination, TableShell } from "@/components/ui/Table";

export function FinanceOwnerRowsSkeleton({ rows = 10 }: { rows?: number }) {
  return (
    <ul className="divide-y divide-border/60" aria-label="Loading owners">
      {Array.from({ length: rows }).map((_, index) => (
        <li key={index} className={OWNER_ROW_LAYOUT.row}>
          <div className={OWNER_ROW_LAYOUT.trigger}>
            <Skeleton className="size-4 shrink-0 rounded-md" />
            <div className={OWNER_ROW_LAYOUT.summary}>
              <Skeleton className="h-4 w-2/3 rounded-md" />
              <div className={OWNER_ROW_LAYOUT.stats}>
                <Skeleton className="h-3.5 w-16 rounded-md" />
                <Skeleton className="h-3.5 w-20 rounded-md" />
                <Skeleton className="h-3.5 w-20 rounded-md" />
              </div>
            </div>
          </div>
          <div className={OWNER_ROW_LAYOUT.actions}>
            <Skeleton className="h-6 w-28 rounded-full" />
            <Skeleton className="h-11 w-40 rounded-xl sm:h-10" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function FinanceBookingsSkeleton() {
  return (
    <div className="w-full space-y-6" aria-label="Loading bookings by owner">
      <div className={OWNER_ROW_LAYOUT.toolbar}>
        <div className="w-full space-y-2 sm:w-64">
          <Skeleton className="h-4 w-12 rounded-md" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
        <Skeleton className="h-11 w-full rounded-xl sm:w-36" />
      </div>
      <TableShell
        footer={<TablePagination page={1} pageSize={10} total={0} label="owners" className="pointer-events-none opacity-50" />}
      >
        <FinanceOwnerRowsSkeleton />
      </TableShell>
    </div>
  );
}
