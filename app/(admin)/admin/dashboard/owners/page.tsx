import React, { Suspense } from "react";

import { type AdminOwnerTab, getAdminOwnersOperations } from "@/app/actions/adminOwnerActions";
import { AdminFilterBarSkeleton } from "@/components/admin/AdminFilterBar";
import AdminOwnersClient from "@/components/admin/AdminOwnersClient";
import { StatCardSkeleton, StatGrid } from "@/components/ui/StatCard";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TablePagination,
  TableRow,
  TableSkeletonRows,
} from "@/components/ui/Table";
import { requireAdminPage } from "@/lib/admin/guard";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Space Owners",
};

const ADMIN_OWNER_TABS = new Set<AdminOwnerTab>([
  "all",
  "verified",
  "pending",
  "withListings",
  "gstRegistered",
]);

function OwnersSkeleton() {
  return (
    <div className="w-full space-y-6" aria-label="Loading space owners">
      <StatGrid columns={6}>
        {Array.from({ length: 6 }).map((_, i) => (
          <StatCardSkeleton key={i} />
        ))}
      </StatGrid>

      <AdminFilterBarSkeleton tabs={5} controls={["w-full sm:w-72", "w-32"]} />

      <Table
        footer={
          <TablePagination
            page={1}
            pageSize={10}
            total={0}
            label="owners"
            className="opacity-50 pointer-events-none"
          />
        }
      >
        <TableHeader>
          <TableRow>
            <TableHead>Owner</TableHead>
            <TableHead>Contact</TableHead>
            <TableHead className="text-center">Verification</TableHead>
            <TableHead className="text-center">Studios</TableHead>
            <TableHead className="text-right">Bookings & GMV</TableHead>
            <TableHead>Joined</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableSkeletonRows rows={10} columns={7} />
        </TableBody>
      </Table>
    </div>
  );
}

async function OwnersData({
  tab,
  page,
  pageSize,
  search,
}: {
  tab: AdminOwnerTab;
  page: number;
  pageSize: number;
  search?: string;
}) {
  const data = await getAdminOwnersOperations({ tab, page, pageSize, search });
  return <AdminOwnersClient {...data} searchQuery={search || ""} />;
}

export default async function AdminOwnersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; tab?: string; pageSize?: string; q?: string }>;
}) {
  await requireAdminPage("owners.manage");

  const { page, tab: requestedTab, pageSize, q: search } = await searchParams;

  const tab = ADMIN_OWNER_TABS.has(requestedTab as AdminOwnerTab)
    ? (requestedTab as AdminOwnerTab)
    : "all";

  const currentPage = Number(page) || 1;
  const currentPageSize = Number(pageSize) || 10;

  return (
    <Suspense fallback={<OwnersSkeleton />}>
      <OwnersData
        tab={tab}
        page={currentPage}
        pageSize={currentPageSize}
        search={search}
      />
    </Suspense>
  );
}
