import { AdminPageSkeleton } from "@/components/admin/AdminPage";
import { FINANCE_MONTH_FILTER_CLASS, FINANCE_OWNER_COLUMNS } from "@/components/admin/bookings/financeLayout";
import FinanceOwnerHeader from "@/components/admin/bookings/FinanceOwnerHeader";
import { Table, TableBody, TablePagination, TableSkeletonRows } from "@/components/ui/Table";

export default function FinanceBookingsSkeleton() {
  return (
    <AdminPageSkeleton
      label="Loading bookings by owner"
      toolbar={{ filters: [FINANCE_MONTH_FILTER_CLASS], controls: ["w-full sm:w-32", "w-full sm:w-40"] }}
    >
      <Table footer={<TablePagination page={1} pageSize={10} total={0} label="owners" className="pointer-events-none opacity-50" />}>
        <FinanceOwnerHeader />
        <TableBody>
          <TableSkeletonRows rows={10} columns={FINANCE_OWNER_COLUMNS.length} />
        </TableBody>
      </Table>
    </AdminPageSkeleton>
  );
}
