import { AdminPageSkeleton } from "@/components/admin/AdminPage";
import AdminTableSkeleton from "@/components/admin/AdminTableSkeleton";
import { FINANCE_MONTH_FILTER_CLASS, FINANCE_OWNER_COLUMNS } from "@/components/admin/bookings/financeLayout";
import FinanceOwnerHeader from "@/components/admin/bookings/FinanceOwnerHeader";

export default function FinanceBookingsSkeleton() {
  return (
    <AdminPageSkeleton
      label="Loading bookings by owner"
      toolbar={{ filters: [FINANCE_MONTH_FILTER_CLASS], controls: ["w-32", "w-40"] }}
    >
      <AdminTableSkeleton label="owners" header={<FinanceOwnerHeader />} columns={FINANCE_OWNER_COLUMNS.length} />
    </AdminPageSkeleton>
  );
}
