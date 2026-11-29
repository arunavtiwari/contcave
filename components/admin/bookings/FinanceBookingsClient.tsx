"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { FiChevronRight, FiDownload } from "react-icons/fi";
import { toast } from "sonner";

import { type AdminBookingRow, type FinanceOwnerGroup, getFinanceBookingsCsv, getFinanceRegisterCsv } from "@/app/actions/adminBookingActions";
import BookingDetailModal from "@/components/admin/bookings/BookingDetailModal";
import BookingsTable from "@/components/admin/bookings/BookingsTable";
import { FinanceOwnerRowsSkeleton } from "@/components/admin/bookings/FinanceBookingsSkeleton";
import { OWNER_ROW_LAYOUT } from "@/components/admin/bookings/financeLayout";
import { CompactPill } from "@/components/admin/bookings/shared";
import { useBookingDetail } from "@/components/admin/bookings/useBookingDetail";
import Button from "@/components/ui/Button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/Collapsible";
import Select, { type SelectOption } from "@/components/ui/Select";
import { EmptyTable, TablePagination, TableShell } from "@/components/ui/Table";
import type { BookingDownload } from "@/lib/admin/bookingDownloads";
import { GST_STATUS_LABELS, type OwnerGstStatus } from "@/lib/admin/financeOwnerGroups";
import { downloadCsv } from "@/lib/csv";
import { cn, formatINR } from "@/lib/utils";

const BOOKINGS_PATH = "/admin/dashboard/bookings";

const GST_PILL_VARIANT = {
  registered: "success",
  unregistered: "secondary",
  mixed: "warning",
} as const satisfies Record<OwnerGstStatus, string>;

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

type Props = {
  month: string;
  monthOptions: SelectOption[];
  page: number;
  pageSize: number;
  pageSizeOptions: number[];
  ownerTotal: number;
  groups: FinanceOwnerGroup[];
  downloadsByBooking: Record<string, BookingDownload[]>;
};

function OwnerRow({
  group,
  downloadsByBooking,
  onOpenDetail,
}: {
  group: FinanceOwnerGroup;
  downloadsByBooking: Record<string, BookingDownload[]>;
  onOpenDetail: (booking: AdminBookingRow) => void;
}) {
  return (
    <Collapsible asChild>
      <li>
        <div className={OWNER_ROW_LAYOUT.row}>
          <CollapsibleTrigger className={cn(OWNER_ROW_LAYOUT.trigger, "hover:bg-muted/40")}>
            <FiChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-90" />
            <span className={OWNER_ROW_LAYOUT.summary}>
              <span className="truncate text-sm font-semibold text-foreground">{group.ownerName}</span>
              <span className={OWNER_ROW_LAYOUT.stats}>
                <span>{plural(group.studioCount, "studio")}</span>
                <span>{plural(group.bookingCount, "booking")}</span>
                <span className="font-medium text-foreground md:text-right">{formatINR(group.totalAmount)}</span>
              </span>
            </span>
          </CollapsibleTrigger>
          <div className={OWNER_ROW_LAYOUT.actions}>
            <CompactPill label={GST_STATUS_LABELS[group.gstStatus]} variant={GST_PILL_VARIANT[group.gstStatus]} />
            {group.documents.map((document) => (
              <Button
                key={document.label}
                href={document.href}
                icon={FiDownload}
                label={document.label}
                outline
                fit
                className="h-11 sm:h-10"
                aria-label={`Download ${document.label} for ${group.ownerName}`}
              />
            ))}
            {group.pendingLabel && <span className="text-xs text-muted-foreground">{group.pendingLabel}</span>}
          </div>
        </div>
        <CollapsibleContent>
          <div className="px-2 pb-4 md:px-4">
            <BookingsTable
              rows={group.bookings}
              showHost={false}
              downloadsByBooking={downloadsByBooking}
              onOpenDetail={onOpenDetail}
              containerClassName="rounded-xl"
            />
          </div>
        </CollapsibleContent>
      </li>
    </Collapsible>
  );
}

export default function FinanceBookingsClient({
  month,
  monthOptions,
  page,
  pageSize,
  pageSizeOptions,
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
    <div className="space-y-6">
      <div className={OWNER_ROW_LAYOUT.toolbar}>
        <div className="w-full sm:w-64">
          <Select<SelectOption>
            inputId="finance-month"
            label="Month"
            size="md"
            options={monthOptions}
            value={selectedMonth}
            onChange={(option) => option && navigate({ month: option.value, page: 1 })}
            isDisabled={isNavigating}
          />
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            label="Export CSV"
            icon={FiDownload}
            size="md"
            outline
            className="sm:w-fit"
            loading={isExporting}
            onClick={exportCsv}
            disabled={ownerTotal === 0 || isNavigating}
          />
          <Button
            label="Export register"
            icon={FiDownload}
            size="md"
            outline
            className="sm:w-fit"
            loading={isExportingRegister}
            onClick={exportRegister}
            disabled={isNavigating}
          />
        </div>
      </div>

      {groups.length === 0 && !isNavigating ? (
        <EmptyTable label={`No bookings in ${selectedMonth?.label ?? month}.`} />
      ) : (
        <TableShell
          footer={
            <TablePagination
              page={page}
              pageSize={pageSize}
              total={ownerTotal}
              pageSizeOptions={pageSizeOptions}
              label="owners"
              hrefForPage={(target, size) => hrefFor({ page: target, pageSize: size })}
              onPageChange={(target) => navigate({ page: target })}
              onPageSizeChange={(size) => navigate({ page: 1, pageSize: size })}
            />
          }
        >
          {isNavigating ? (
            <FinanceOwnerRowsSkeleton rows={Math.min(Math.max(groups.length, 1), 10)} />
          ) : (
            <ul className="divide-y divide-border/60">
              {groups.map((group) => (
                <OwnerRow key={group.ownerId} group={group} downloadsByBooking={downloadsByBooking} onOpenDetail={openBookingDetail} />
              ))}
            </ul>
          )}
        </TableShell>
      )}

      <BookingDetailModal booking={selectedBooking} detail={bookingDetail} onClose={closeBookingDetail} />
    </div>
  );
}
