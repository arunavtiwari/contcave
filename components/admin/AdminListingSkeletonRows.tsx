import { AdminPageSkeleton } from "@/components/admin/AdminPage";
import ListingsTableHeader from "@/components/admin/listings/ListingsTableHeader";
import { type ListingView, NAME_COLUMN_WIDTH } from "@/components/admin/listings/listingsView";
import Skeleton from "@/components/ui/Skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TablePagination,
  TableRow,
} from "@/components/ui/Table";
import { cn } from "@/lib/utils";

const RowActionsSkeleton = () => <Skeleton className="ml-auto size-11 rounded-xl sm:size-9" />;

function AdminListingSkeletonRows({ count = 6 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, idx) => (
        <TableRow key={idx} className="hover:bg-transparent select-none">
          <TableCell>
            <div className={cn("flex items-center gap-3", NAME_COLUMN_WIDTH)}>
              <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
              <div className="min-w-0 space-y-2">
                <Skeleton className="h-4 w-44 rounded-md" />
                <Skeleton className="h-3 w-28 rounded-md" />
              </div>
            </div>
          </TableCell>
          <TableCell>
            <div className="min-w-48 space-y-1.5">
              <Skeleton className="h-4 w-32 rounded-md" />
              <Skeleton className="h-3 w-40 rounded-md" />
              <Skeleton className="h-4.5 w-20 rounded-full" />
            </div>
          </TableCell>
          <TableCell>
            <Skeleton className="h-5 w-20 rounded-full" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-16 rounded-md" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-24 rounded-md" />
          </TableCell>
          <TableCell className="text-right">
            <RowActionsSkeleton />
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}

function CuratedListingSkeletonRows({ count = 6 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, idx) => (
        <TableRow key={idx} className="hover:bg-transparent select-none">
          <TableCell>
            <div className={NAME_COLUMN_WIDTH}>
              <Skeleton className="h-4 w-40 rounded-md" />
            </div>
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-28 rounded-md" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-10 rounded-md" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-5 w-20 rounded-full" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-5 w-24 rounded-full" />
          </TableCell>
          <TableCell className="text-right">
            <RowActionsSkeleton />
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}

export const LISTING_SKELETON_ROWS: Record<ListingView, typeof AdminListingSkeletonRows> = {
  STANDARD: AdminListingSkeletonRows,
  CURATED: CuratedListingSkeletonRows,
};

const SKELETON_ROWS = 10;

export function AdminListingsPageSkeleton({ view }: { view: ListingView }) {
  const Rows = LISTING_SKELETON_ROWS[view];
  return (
    <AdminPageSkeleton
      label="Loading listings"
      stats={{ count: 4, columns: 4 }}
      toolbar={{ tabs: [2, 4], controls: ["w-full sm:w-72", "w-full sm:w-56", ...(view === "CURATED" ? ["w-36"] : [])] }}
    >
      <Table
        footer={<TablePagination page={1} pageSize={SKELETON_ROWS} total={0} label="listings" className="pointer-events-none opacity-50" />}
      >
        <ListingsTableHeader view={view} />
        <TableBody>
          <Rows count={SKELETON_ROWS} />
        </TableBody>
      </Table>
    </AdminPageSkeleton>
  );
}

