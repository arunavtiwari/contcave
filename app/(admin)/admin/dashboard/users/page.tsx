import { Suspense } from "react";

import { getAdminUsers } from "@/app/actions/adminUserActions";
import { AdminPageSkeleton } from "@/components/admin/AdminPage";
import AdminUsersClient from "@/components/admin/AdminUsersClient";
import UsersTableHeader, { USER_COLUMNS } from "@/components/admin/UsersTableHeader";
import { Table, TableBody, TablePagination, TableSkeletonRows } from "@/components/ui/Table";
import { requireAdminPage } from "@/lib/admin/guard";
import { USER_ROLE_TABS } from "@/lib/admin/userRoles";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Users",
};

type SearchParams = { tab?: string; page?: string; pageSize?: string; q?: string };

function UsersSkeleton() {
  return (
    <AdminPageSkeleton label="Loading users" toolbar={{ tabs: USER_ROLE_TABS.length, controls: ["w-full sm:w-72", "w-full sm:w-28"] }}>
      <Table footer={<TablePagination page={1} pageSize={20} total={0} label="users" className="pointer-events-none opacity-50" />}>
        <UsersTableHeader />
        <TableBody>
          <TableSkeletonRows rows={10} columns={USER_COLUMNS.length} />
        </TableBody>
      </Table>
    </AdminPageSkeleton>
  );
}

async function UsersData({ tab, page, pageSize, q, currentUserId }: SearchParams & { currentUserId: string }) {
  const data = await getAdminUsers({ tab, page, pageSize, search: q });
  return <AdminUsersClient {...data} search={q?.trim() ?? ""} currentUserId={currentUserId} />;
}

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const currentUser = await requireAdminPage("users.manage");
  const params = await searchParams;

  return (
    <Suspense fallback={<UsersSkeleton />}>
      <UsersData {...params} currentUserId={currentUser.id} />
    </Suspense>
  );
}
