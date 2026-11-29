"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FiChevronRight, FiDownload } from "react-icons/fi";
import { toast } from "sonner";

import { type AdminBookingRow, type FinanceOwnerGroup, getFinanceBookingsCsv, getFinanceRegisterCsv } from "@/app/actions/adminBookingActions";
import AdminFilterBar from "@/components/admin/AdminFilterBar";
import AdminPage from "@/components/admin/AdminPage";
import BookingDetailModal from "@/components/admin/bookings/BookingDetailModal";
import BookingsTable from "@/components/admin/bookings/BookingsTable";
import { FINANCE_MONTH_FILTER_CLASS, FINANCE_OWNER_COLUMNS } from "@/components/admin/bookings/financeLayout";
import FinanceOwnerHeader from "@/components/admin/bookings/FinanceOwnerHeader";
import { CompactPill } from "@/components/admin/bookings/shared";
import { useBookingDetail } from "@/components/admin/bookings/useBookingDetail";
import Button from "@/components/ui/Button";
import RowActions from "@/components/ui/RowActions";
import Select, { type SelectOption } from "@/components/ui/Select";
import { EmptyTable, Table, TableBody, TableCell, TablePagination, TableRow, TableSkeletonRows } from "@/components/ui/Table";
import type { BookingDownload } from "@/lib/admin/bookingDownloads";
import { GST_STATUS_LABELS, type OwnerGstStatus } from "@/lib/admin/financeOwnerGroups";
import { ADMIN_PAGE_SIZES } from "@/lib/admin/pagination";
import { downloadCsv } from "@/lib/csv";
import { cn, formatINR } from "@/lib/utils";

const BOOKINGS_PATH = "/admin/dashboard/bookings";

const GST_PILL_VARIANT = {
  registered: "success",
  unregistered: "secondary",
  mixed: "warning",
} as const satisfies Record<OwnerGstStatus, string>;

type Props = {
  month: string;
  monthOptions: SelectOption[];
  page: number;
  pageSize: number;
  ownerTotal: number;
  groups: FinanceOwnerGroup[];
  downloadsByBooking: Record<string, BookingDownload[]>;
};

function OwnerRows({
  group,
  downloadsByBooking,
  onOpenDetail,
}: {
  group: FinanceOwnerGroup;
  downloadsByBooking: Record<string, BookingDownload[]>;
  onOpenDetail: (booking: AdminBookingRow) => void;
}) {
  const [open, setOpen] = useState(false);
  const detailsId = `owner-${group.ownerId}-bookings`;

  return (
    <>
      <TableRow
        data-state={open ? "selected" : undefined}
        className="cursor-pointer"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a, button, [role='menu']")) return;
          setOpen((value) => !value);
        }}
      >
        <TableCell className="w-12 pr-0">
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls={detailsId}
            aria-label={`${open ? "Hide" : "Show"} bookings for ${group.ownerName}`}
            className="flex size-8 items-center justify-center rounded-md border border-transparent text-muted-foreground outline-none focus-visible:border-foreground pointer-coarse:size-11"
          >
            <FiChevronRight size={16} aria-hidden="true" className={cn("transition-transform", open && "rotate-90")} />
          </button>
        </TableCell>
        <TableCell className="font-medium">{group.ownerName}</TableCell>
        <TableCell className="text-right tabular-nums">{group.studioCount}</TableCell>
        <TableCell className="text-right tabular-nums">{group.bookingCount}</TableCell>
        <TableCell className="text-right font-medium tabular-nums">{formatINR(group.totalAmount)}</TableCell>
        <TableCell className="text-center">
          <CompactPill label={GST_STATUS_LABELS[group.gstStatus]} variant={GST_PILL_VARIANT[group.gstStatus]} />
        </TableCell>
        <TableCell className="text-right">
          <RowActions
            ariaLabel={`Monthly documents for ${group.ownerName}`}
            emptyTooltip={group.pendingLabel ?? "No monthly document yet"}
            actions={group.documents.map((document) => ({ label: `Download ${document.label.toLowerCase()}`, href: document.href, icon: FiDownload }))}
          />
        </TableCell>
      </TableRow>
      {open && (
        <TableRow id={detailsId} className="hover:bg-transparent">
          <TableCell colSpan={FINANCE_OWNER_COLUMNS.length} className="bg-neutral-50 p-3">
            <BookingsTable
              rows={group.bookings}
              showHost={false}
              downloadsByBooking={downloadsByBooking}
              onOpenDetail={onOpenDetail}
              containerClassName="rounded-xl"
            />
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

export default function FinanceBookingsClient({
  month,
  monthOptions,
  page,
  pageSize,
  ownerTotal,
  groups,
  downloadsByBooking,
}: Props) {
  const router = useRouter();
  const [isNavigating, startNavigation] = useTransition();
  const [isExporting, startExport] = useTransition();
  const [isExportingRegister, startRegisterExport] = useTransition();
  const { selectedBooking, bookingDetail, openBookingDetail, closeBookingDetail } = useBookingDetail();

  const selectedMonth = monthOptions.find((option) => option.value === month) ?? null;
  const hrefFor = (next: { month?: string; page?: number; pageSize?: number }) => {
    const search = new URLSearchParams({
      month: next.month ?? month,
      page: String(next.page ?? page),
      pageSize: String(next.pageSize ?? pageSize),
    });
    return `${BOOKINGS_PATH}?${search.toString()}`;
  };
  const navigate = (next: Parameters<typeof hrefFor>[0]) => startNavigation(() => router.push(hrefFor(next), { scroll: false }));

  const exportCsv = () => startExport(async () => {
    try {
      const { month: exportedMonth, rows } = await getFinanceBookingsCsv({ month });
      downloadCsv(`contcave-bookings-${exportedMonth}.csv`, rows);
    } catch {
      toast.error("Couldn't export the bookings");
    }
  });

  const exportRegister = () => startRegisterExport(async () => {
    try {
      const { month: exportedMonth, rows } = await getFinanceRegisterCsv({ month });
      if (rows.length === 0) {
        toast.info(`No documents were issued in ${selectedMonth?.label ?? exportedMonth}`);
        return;
      }
      downloadCsv(`contcave-document-register-${exportedMonth}.csv`, rows);
    } catch {
      toast.error("Couldn't export the document register");
    }
  });

  return (
    <AdminPage
      toolbar={(
        <AdminFilterBar
          tabs={(
            <div className={FINANCE_MONTH_FILTER_CLASS}>
              <Select<SelectOption>
                inputId="finance-month"
                aria-label="Month"
                size="sm"
                isSearchable={false}
                options={monthOptions}
                value={selectedMonth}
                onChange={(option) => option && navigate({ month: option.value, page: 1 })}
                isDisabled={isNavigating}
              />
            </div>
          )}
        >
          <Button
            label="Export CSV"
            icon={FiDownload}
            fit
            size="sm"
            outline
            loading={isExporting}
            onClick={exportCsv}
            disabled={ownerTotal === 0 || isNavigating}
          />
          <Button
            label="Export register"
            icon={FiDownload}
            fit
            size="sm"
            outline
            loading={isExportingRegister}
            onClick={exportRegister}
            disabled={isNavigating}
          />
        </AdminFilterBar>
      )}
    >
      {groups.length === 0 && !isNavigating ? (
        <EmptyTable label={`No bookings in ${selectedMonth?.label ?? month}.`} />
      ) : (
        <Table
          footer={
            <TablePagination
              page={page}
              pageSize={pageSize}
              total={ownerTotal}
              pageSizeOptions={[...ADMIN_PAGE_SIZES]}
              label="owners"
              hrefForPage={(target, size) => hrefFor({ page: target, pageSize: size })}
              onPageChange={(target) => navigate({ page: target })}
              onPageSizeChange={(size) => navigate({ page: 1, pageSize: size })}
            />
          }
        >
          <FinanceOwnerHeader />
          <TableBody>
            {isNavigating ? (
              <TableSkeletonRows rows={Math.min(Math.max(groups.length, 1), 10)} columns={FINANCE_OWNER_COLUMNS.length} />
            ) : (
              groups.map((group) => (
                <OwnerRows key={group.ownerId} group={group} downloadsByBooking={downloadsByBooking} onOpenDetail={openBookingDetail} />
              ))
            )}
          </TableBody>
        </Table>
      )}

      <BookingDetailModal booking={selectedBooking} detail={bookingDetail} onClose={closeBookingDetail} />
    </AdminPage>
  );
}
