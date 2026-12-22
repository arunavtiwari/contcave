"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { type FormEvent, useOptimistic, useState, useTransition } from "react";
import { FiActivity, FiAlertCircle, FiDollarSign, FiDownload, FiHome, FiShield, FiUsers } from "react-icons/fi";

import type { AdminOwnersPageData, AdminOwnerTab } from "@/app/actions/adminOwnerActions";
import AdminFilterBar from "@/components/admin/AdminFilterBar";
import AdminPage from "@/components/admin/AdminPage";
import AdminTabs from "@/components/admin/AdminTabs";
import OwnerRow from "@/components/admin/owners/OwnerRow";
import OwnersTableHeader, { OWNER_COLUMN_COUNT } from "@/components/admin/owners/OwnersTableHeader";
import { useOwnerDetail } from "@/components/admin/owners/useOwnerDetail";
import Button from "@/components/ui/Button";
import SearchInput from "@/components/ui/SearchInput";
import StatCard, { StatGrid } from "@/components/ui/StatCard";
import { EmptyTable, Table, TableBody, TablePagination, TableSkeletonRows } from "@/components/ui/Table";
import { ADMIN_PAGE_SIZES } from "@/lib/admin/pagination";
import { downloadCustomCsv } from "@/lib/csv";
import { formatINR, formatISTDate, formatStatus } from "@/lib/utils";

const EditOwnerModal = dynamic(() => import("@/components/admin/EditOwnerModal"), { ssr: false });
const OwnerDetailModal = dynamic(() => import("@/components/admin/owners/OwnerDetailModal"), { ssr: false });

interface AdminOwnersClientProps extends AdminOwnersPageData {
  searchQuery: string;
}

const OWNERS_PATH = "/admin/dashboard/owners";

const OWNER_TABS: Array<{ key: AdminOwnerTab; label: string }> = [
  { key: "all", label: "All owners" },
  { key: "verified", label: "Fully verified" },
  { key: "pending", label: "Pending verification" },
  { key: "withListings", label: "Active hosts" },
  { key: "gstRegistered", label: "GST registered" },
];

function ownersHref(tab: AdminOwnerTab, page: number, pageSize: number, query: string) {
  const params = new URLSearchParams({ tab, page: String(page), pageSize: String(pageSize) });
  if (query.trim()) params.set("q", query.trim());
  return `${OWNERS_PATH}?${params.toString()}`;
}

export default function AdminOwnersClient({ searchQuery, ...data }: AdminOwnersClientProps) {
  const router = useRouter();
  const [optimisticTab, setOptimisticTab] = useOptimistic<AdminOwnerTab>(data.activeTab);
  const [search, setSearch] = useState<string>(searchQuery);
  const [isNavigating, startNavTransition] = useTransition();

  const { detail, openOwnerDetail, closeOwnerDetail } = useOwnerDetail();
  const [editOwnerId, setEditOwnerId] = useState<string | null>(null);
  const [prevSearchQuery, setPrevSearchQuery] = useState(searchQuery);
  if (searchQuery !== prevSearchQuery) {
    setPrevSearchQuery(searchQuery);
    setSearch(searchQuery);
  }

  const navigateTab = (
    nextTab: AdminOwnerTab,
    nextPage = 1,
    nextPageSize = data.pageSize,
    nextSearch = search
  ) =>
    startNavTransition(() => {
      setOptimisticTab(nextTab);
      router.push(ownersHref(nextTab, nextPage, nextPageSize, nextSearch), { scroll: false });
    });

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    navigateTab(optimisticTab, 1, data.pageSize, search);
  };

  const handleSearchClear = () => {
    setSearch("");
    navigateTab(optimisticTab, 1, data.pageSize, "");
  };

  const handleExportCsv = () => {
    if (data.owners.length === 0) return;

    const headers = [
      "Owner ID",
      "Name",
      "Email",
      "Phone",
      "City",
      "Verification Status",
      "Verification Stage",
      "Total Spaces",
      "Active Spaces",
      "Bank Name",
      "Account Number (Masked)",
      "IFSC Code",
      "Company Name",
      "GSTIN",
      "GST Scheme",
      "Cashfree Vendor ID",
      "Total Bookings",
      "Total Revenue (INR)",
      "Joined Date",
    ];

    const rows = data.owners.map((o) => [
      o.id,
      o.name,
      o.email,
      o.phone,
      o.location,
      o.isVerified ? "Verified" : "Pending",
      `Stage ${o.verificationStage}`,
      o.listingsCount,
      o.activeListingsCount,
      o.bankName || "Not Set",
      o.accountNumberMasked || "Not Set",
      o.ifscCode || "Not Set",
      o.companyName || "Not Set",
      o.gstin || "Non-GST",
      o.gstin ? (o.gstScheme ? formatStatus(o.gstScheme) : "Not asked") : "",
      o.cashfreeVendorId || "Not Registered",
      o.completedBookingsCount,
      o.totalRevenue,
      formatISTDate(o.createdAt),
    ]);

    downloadCustomCsv(`contcave-space-owners-${optimisticTab}.csv`, headers, rows);
  };

  const paginationFooter = (
    <TablePagination
      page={data.page}
      pageSize={data.pageSize}
      total={data.total}
      pageSizeOptions={[...ADMIN_PAGE_SIZES]}
      label="space owners"
      hrefForPage={(page, size) => ownersHref(optimisticTab, page, size || data.pageSize, searchQuery)}
      onPageSizeChange={(newSize) => navigateTab(optimisticTab, 1, newSize, search)}
      onPageChange={(page) => navigateTab(optimisticTab, page, data.pageSize, search)}
    />
  );

  return (
    <AdminPage
      stats={(
      <StatGrid columns={6}>
        <StatCard icon={FiUsers} tone="info" label="Space owners" value={data.summary.totalOwners} />
        <StatCard icon={FiShield} tone="success" label="Fully verified" value={data.summary.verifiedOwners} />
        <StatCard icon={FiAlertCircle} tone="warning" label="Pending verification" value={data.summary.pendingOwners} />
        <StatCard icon={FiHome} tone="neutral" label="Active studios" value={data.summary.activeStudios} />
        <StatCard icon={FiActivity} tone="info" label="Completed bookings" value={data.summary.totalBookings} />
        <StatCard icon={FiDollarSign} tone="success" label="Gross revenue (GMV)" value={formatINR(data.summary.totalRevenue)} />
      </StatGrid>
      )}
      toolbar={(
      <AdminFilterBar
        tabs={(
          <AdminTabs
            activeId={optimisticTab}
            ariaLabel="Space owner views"
            onSelect={(nextTab) => navigateTab(nextTab as AdminOwnerTab, 1, data.pageSize, search)}
            items={OWNER_TABS.map((item) => ({
              id: item.key,
              label: item.label,
              count: data.tabCounts[item.key],
              href: ownersHref(item.key, 1, data.pageSize, searchQuery),
            }))}
          />
        )}
      >
        <form onSubmit={handleSearchSubmit} role="search" className="sm:w-72">
          <SearchInput
            id="admin-owner-search"
            aria-label="Search space owners"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={handleSearchClear}
            placeholder="Search owners"
          />
        </form>
        <Button
          label="Export CSV"
          icon={FiDownload}
          fit
          size="sm"
          outline
          onClick={handleExportCsv}
          disabled={data.owners.length === 0 || isNavigating}
        />
      </AdminFilterBar>
      )}
    >
      {data.owners.length > 0 || isNavigating ? (
        <Table footer={paginationFooter}>
          <OwnersTableHeader />
          <TableBody>
            {isNavigating ? (
              <TableSkeletonRows rows={Math.min(data.pageSize, 10)} columns={OWNER_COLUMN_COUNT} />
            ) : (
              data.owners.map((owner) => (
                <OwnerRow key={owner.id} owner={owner} onView={openOwnerDetail} onEdit={setEditOwnerId} />
              ))
            )}
          </TableBody>
        </Table>
      ) : (
        <EmptyTable label="No space owners found matching the selected criteria." />
      )}

      <OwnerDetailModal state={detail} onClose={closeOwnerDetail} />
      <EditOwnerModal ownerId={editOwnerId} onClose={() => setEditOwnerId(null)} />
    </AdminPage>
  );
}
