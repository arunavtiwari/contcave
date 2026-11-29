"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FiMail, FiShield, FiUserPlus, FiUserX } from "react-icons/fi";
import { toast } from "sonner";

import { type AdminUserRow, type AdminUsersPageData, changeUserRoleAction, resendStaffInviteAction } from "@/app/actions/adminUserActions";
import AdminFilterBar from "@/components/admin/AdminFilterBar";
import AdminPage from "@/components/admin/AdminPage";
import AdminTabs from "@/components/admin/AdminTabs";
import InviteStaffModal from "@/components/admin/InviteStaffModal";
import UsersTableHeader, { USER_COLUMNS } from "@/components/admin/UsersTableHeader";
import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import Pill from "@/components/ui/Pill";
import RowActions from "@/components/ui/RowActions";
import SearchInput from "@/components/ui/SearchInput";
import { Table, TableBody, TableCell, TablePagination, TableRow } from "@/components/ui/Table";
import { ADMIN_PAGE_SIZES } from "@/lib/admin/pagination";
import { allowedRoleChanges, ROLE_LABELS, roleAfter, type RoleChange, USER_ROLE_TABS, type UserRoleTab } from "@/lib/admin/userRoles";
import { USERS_PATH, usersHref } from "@/lib/admin/usersHref";
import { isStaff } from "@/lib/user/permissions";
import { formatISTDate } from "@/lib/utils";

type Props = AdminUsersPageData & { search: string; currentUserId: string };

type PendingChange = { user: AdminUserRow; change: RoleChange };

const TAB_LABELS: Record<UserRoleTab, string> = {
  all: "All",
  ADMIN: "Admins",
  FINANCE: "Finance",
  OWNER: "Owners",
  CUSTOMER: "Customers",
};

const changeLabel = (change: RoleChange, user: AdminUserRow) =>
  change === "revoke" ? `Remove ${ROLE_LABELS[user.role].toLowerCase()} access` : `Make ${ROLE_LABELS[change].toLowerCase()}`;

const displayName = (user: AdminUserRow) => user.name || user.email || "This user";

export default function AdminUsersClient({ users, total, page, pageSize, tab, tabCounts, adminCount, search, currentUserId }: Props) {
  const router = useRouter();
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [isSaving, startSaving] = useTransition();

  const confirmChange = () => {
    if (!pending) return;
    const { user, change } = pending;
    startSaving(async () => {
      const res = await changeUserRoleAction({ userId: user.id, change });
      if (!res.success) {
        toast.error(res.error || "Couldn't change the role");
        return;
      }
      toast.success(`${displayName(user)} is now ${ROLE_LABELS[roleAfter(change, user.listingCount > 0)].toLowerCase()}.`);
      setPending(null);
      router.refresh();
    });
  };

  const resendInvite = (user: AdminUserRow) =>
    startSaving(async () => {
      const res = await resendStaffInviteAction({ userId: user.id });
      if (res.success) toast.success(`Setup email sent to ${user.email}.`);
      else toast.error(res.error || "Couldn't send the email");
    });

  return (
    <AdminPage
      toolbar={(
      <AdminFilterBar
        tabs={(
          <AdminTabs
            activeId={tab}
            ariaLabel="Filter users by role"
            items={USER_ROLE_TABS.map((id) => ({
              id,
              label: TAB_LABELS[id],
              count: tabCounts[id],
              href: usersHref({ tab: id, q: search }),
            }))}
          />
        )}
      >
        <form action={USERS_PATH} method="get" role="search" className="sm:w-72">
          {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
          <SearchInput
            id="user-search"
            name="q"
            aria-label="Search users"
            defaultValue={search}
            placeholder="Search by name, email or phone"
          />
        </form>
        <Button label="Add staff" icon={FiUserPlus} fit size="sm" onClick={() => setIsInviteOpen(true)} />
      </AdminFilterBar>
      )}
    >

      <Table
        footer={(
          <TablePagination
            page={page}
            pageSize={pageSize}
            total={total}
            pageSizeOptions={[...ADMIN_PAGE_SIZES]}
            onPageSizeChange={(nextSize) => router.push(usersHref({ tab, page: 1, pageSize: nextSize, q: search }))}
            label="users"
            hrefForPage={(nextPage, nextSize) => usersHref({ tab, page: nextPage, pageSize: nextSize ?? pageSize, q: search })}
          />
        )}
      >
        <UsersTableHeader />
        <TableBody>
          {users.length === 0 ? (
            <TableRow>
              <TableCell colSpan={USER_COLUMNS.length} className="py-10 text-center text-sm text-muted-foreground">
                {search ? `No users match "${search}".` : "No users here yet."}
              </TableCell>
            </TableRow>
          ) : (
            users.map((user) => {
              const isSelf = user.id === currentUserId;
              const invitePending = isStaff(user.role) && !user.hasPassword;
              return (
                <TableRow key={user.id} data-testid="user-row">
                  <TableCell>
                    <div className="font-medium text-foreground">
                      {user.name || "—"}
                      {isSelf && <span className="text-muted-foreground"> (you)</span>}
                    </div>
                    <div className="text-sm text-muted-foreground">{user.email || "No email"}</div>
                  </TableCell>
                  <TableCell className="text-sm">{user.phone || "—"}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-center gap-2 whitespace-nowrap">
                      <Pill label={ROLE_LABELS[user.role]} variant={isStaff(user.role) ? "info" : "secondary"} size="xs" />
                      {invitePending && <Pill label="Invite pending" variant="warning" size="xs" />}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{formatISTDate(user.createdAt)}</TableCell>
                  <TableCell className="text-right">
                    {!isSelf && (
                      <RowActions
                        ariaLabel={`Actions for ${displayName(user)}`}
                        disabled={isSaving}
                        emptyTooltip="No changes allowed"
                        actions={[
                          ...(invitePending && user.email ? [{ label: "Resend invite", icon: FiMail, onSelect: () => resendInvite(user) }] : []),
                          ...allowedRoleChanges({ actorId: currentUserId, target: user, ownsListings: user.listingCount > 0, adminCount }).map((change) => ({
                            label: changeLabel(change, user),
                            icon: change === "revoke" ? FiUserX : FiShield,
                            destructive: change === "revoke",
                            onSelect: () => setPending({ user, change }),
                          })),
                        ]}
                      />
                    )}
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>

      <InviteStaffModal
        isOpen={isInviteOpen}
        onClose={() => {
          setIsInviteOpen(false);
          router.refresh();
        }}
      />

      <Modal
        isOpen={pending !== null}
        onCloseAction={() => setPending(null)}
        onSubmitAction={confirmChange}
        title={pending ? changeLabel(pending.change, pending.user) : ""}
        actionLabel={isSaving ? "Saving…" : "Confirm"}
        disabled={isSaving}
        body={pending ? (
          <p className="text-base text-foreground">
            {displayName(pending.user)} will become{" "}
            <strong>{ROLE_LABELS[roleAfter(pending.change, pending.user.listingCount > 0)].toLowerCase()}</strong>
            {pending.change === "revoke" ? " and lose access to the admin panel." : "."} The change applies the next time
            they open a page.
          </p>
        ) : undefined}
      />
    </AdminPage>
  );
}
