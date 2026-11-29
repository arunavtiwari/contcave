import { redirect } from "next/navigation";
import React, { Suspense } from "react";

import { getAdminBookingOperations, getFinanceBookingsByOwner } from "@/app/actions/adminBookingActions";
import AdminBookingsClient from "@/components/admin/AdminBookingsClient";
import { BOOKING_COLUMNS, BookingsTableHeader } from "@/components/admin/bookings/BookingsTable";
import FinanceBookingsClient from "@/components/admin/bookings/FinanceBookingsClient";
import FinanceBookingsSkeleton from "@/components/admin/bookings/FinanceBookingsSkeleton";
import Skeleton from "@/components/ui/Skeleton";
import { StatCardSkeleton, StatGrid } from "@/components/ui/StatCard";
import { Table, TableBody, TablePagination, TableSkeletonRows } from "@/components/ui/Table";
import { type AdminBookingTab, bookingTabFor, bookingTabsFor, showsBookingDownloads } from "@/lib/admin/bookingTabs";
import { requireAdminPage } from "@/lib/admin/guard";
import type { UserRole } from "@/types/user";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Bookings",
};

function BookingsSkeleton({ tabCount }: { tabCount: number }) {
  const statCount = tabCount > 1 ? 6 : 3;
  return (
    <div className="w-full space-y-6" aria-label="Loading bookings operations">
      <div className="flex items-center justify-end">
        <Skeleton className="h-8 w-24 rounded-lg" />
      </div>

      <StatGrid columns={statCount}>
        {Array.from({ length: statCount }).map((_, i) => (
          <StatCardSkeleton key={i} />
        ))}
      </StatGrid>

      {tabCount > 1 && (
        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/40 p-1">
          {Array.from({ length: tabCount }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-24 rounded-lg" />
          ))}
        </div>
      )}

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
    </div>
  );
}

async function BookingsData({
  tab,
  page,
  pageSize,
  role,
}: {
  tab: AdminBookingTab;
  page: number;
  pageSize: number;
  role: UserRole;
}) {
  const data = await getAdminBookingOperations({ tab, page, pageSize });
  return <AdminBookingsClient {...data} role={role} />;
}

async function FinanceBookingsData(params: { month?: string; page?: string; pageSize?: string }) {
  const data = await getFinanceBookingsByOwner(params);
  return <FinanceBookingsClient {...data} />;
}

export default async function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; tab?: string; pageSize?: string; month?: string }>;
}) {
  const currentUser = await requireAdminPage("bookings.view");

  const { page, tab: requestedTab, pageSize, month } = await searchParams;
  if (showsBookingDownloads(currentUser.role)) {
    return (
      <Suspense fallback={<FinanceBookingsSkeleton />}>
        <FinanceBookingsData month={month} page={page} pageSize={pageSize} />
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

  const currentPage = Number(page) || 1;
  const currentPageSize = Number(pageSize) || 10;

  return (
    <Suspense fallback={<BookingsSkeleton tabCount={bookingTabsFor(currentUser.role).length} />}>
      <BookingsData tab={tab} page={currentPage} pageSize={currentPageSize} role={currentUser.role} />
    </Suspense>
  );
}
