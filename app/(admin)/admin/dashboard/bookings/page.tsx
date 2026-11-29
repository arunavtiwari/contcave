import { redirect } from "next/navigation";
import React, { Suspense } from "react";

import { getAdminBookingOperations, getFinanceBookingsByOwner } from "@/app/actions/adminBookingActions";
import AdminBookingsClient from "@/components/admin/AdminBookingsClient";
import { AdminPageSkeleton } from "@/components/admin/AdminPage";
import { BOOKING_COLUMNS, BookingsTableHeader } from "@/components/admin/bookings/BookingsTable";
import FinanceBookingsClient from "@/components/admin/bookings/FinanceBookingsClient";
import FinanceBookingsSkeleton from "@/components/admin/bookings/FinanceBookingsSkeleton";
import { Table, TableBody, TablePagination, TableSkeletonRows } from "@/components/ui/Table";
import { type AdminBookingTab, bookingTabFor, bookingTabsFor, showsBookingDownloads } from "@/lib/admin/bookingTabs";
import { requireAdminPage } from "@/lib/admin/guard";
import { type AdminPageQuery, parseAdminPage } from "@/lib/admin/pagination";
import type { UserRole } from "@/types/user";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Bookings",
};

function BookingsSkeleton({ tabCount }: { tabCount: number }) {
  return (
    <AdminPageSkeleton
      label="Loading bookings operations"
      stats={{ count: 6, columns: 6 }}
      toolbar={{ tabs: tabCount, controls: ["w-32", "w-40"] }}
    >

      <Table
        footer={
          <TablePagination
            page={1}
            pageSize={10}
            total={0}
            label="bookings"
            className="opacity-50 pointer-events-none"
          />
        }
      >
        <BookingsTableHeader />
        <TableBody>
          <TableSkeletonRows rows={10} columns={BOOKING_COLUMNS.length} />
        </TableBody>
      </Table>
    </AdminPageSkeleton>
  );
}

async function BookingsData({ tab, role, ...page }: AdminPageQuery & { tab: AdminBookingTab; role: UserRole }) {
  const data = await getAdminBookingOperations({ tab, ...page });
  return <AdminBookingsClient {...data} role={role} />;
}

async function FinanceBookingsData(params: AdminPageQuery & { month?: string }) {
  const data = await getFinanceBookingsByOwner(params);
  return <FinanceBookingsClient {...data} />;
}

export default async function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; tab?: string; pageSize?: string; month?: string }>;
}) {
  const currentUser = await requireAdminPage("bookings.view");

  const { tab: requestedTab, month, ...pageParams } = await searchParams;
  const page = parseAdminPage(pageParams);
  if (showsBookingDownloads(currentUser.role)) {
    return (
      <Suspense fallback={<FinanceBookingsSkeleton />}>
        <FinanceBookingsData month={month} {...page} />
      </Suspense>
    );
  }
  if (requestedTab === "jobLogs") {
    redirect("/admin/dashboard/logs");
  }
  const tab = bookingTabFor(currentUser.role, requestedTab);
  if (requestedTab && requestedTab !== tab) {
    redirect(`/admin/dashboard/bookings?tab=${tab}`);
  }

  return (
    <Suspense fallback={<BookingsSkeleton tabCount={bookingTabsFor(currentUser.role).length} />}>
      <BookingsData tab={tab} role={currentUser.role} {...page} />
    </Suspense>
  );
}
