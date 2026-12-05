import type { ReactNode } from "react";
import { FiDownload, FiExternalLink, FiEye } from "react-icons/fi";

import type { AdminBookingRow } from "@/app/actions/adminBookingActions";
import { bookingStatus, CompactPill } from "@/components/admin/bookings/shared";
import RowActions, { type RowAction } from "@/components/ui/RowActions";
import {
  EmptyTable,
  Table,
  TableBody,
  TableCell,
  TableCellText,
  TableHead,
  TableHeader,
  TableRow,
  TableSkeletonRows,
} from "@/components/ui/Table";
import type { BookingDownload } from "@/lib/admin/bookingDownloads";
import { formatINR, formatShortDate } from "@/lib/utils";

type Props = {
  rows: AdminBookingRow[];
  footer?: ReactNode;
  isLoading?: boolean;
  pageSize?: number;
  onOpenDetail: (booking: AdminBookingRow) => void;
  downloadsByBooking?: Record<string, BookingDownload[]>;
  showHost?: boolean;
  containerClassName?: string;
};

type BookingColumn = { label: string; className?: string };

export const BOOKING_COLUMNS: ReadonlyArray<BookingColumn> = [
  { label: "Booking" },
  { label: "Studio" },
  { label: "Customer" },
  { label: "Host" },
  { label: "Schedule" },
  { label: "Amount", className: "text-right" },
  { label: "Status", className: "text-center" },
  { label: "Actions", className: "text-right" },
];

const HOST_COLUMN = "Host";

function documentActions(booking: AdminBookingRow, downloadsByBooking?: Record<string, BookingDownload[]>): RowAction[] {
  if (downloadsByBooking) {
    return (downloadsByBooking[booking.id] ?? []).map((download) => ({ label: download.label, href: download.href, icon: FiDownload }));
  }
  const invoiceUrl = booking.customerInvoiceUrl;
  if (!invoiceUrl) return [];
  return [
    { label: "View customer invoice PDF", icon: FiEye, onSelect: () => window.open(invoiceUrl, "_blank", "noopener,noreferrer") },
    { label: "Download customer invoice PDF", icon: FiDownload, href: `${invoiceUrl}?download=1` },
  ];
}

const bookingActions = (
  booking: AdminBookingRow,
  onOpenDetail: (booking: AdminBookingRow) => void,
  downloadsByBooking?: Record<string, BookingDownload[]>,
): RowAction[] => [
  { label: "View details", icon: FiExternalLink, onSelect: () => onOpenDetail(booking) },
  ...documentActions(booking, downloadsByBooking),
];

const bookingColumns = (showHost: boolean) =>
  showHost ? BOOKING_COLUMNS : BOOKING_COLUMNS.filter((column) => column.label !== HOST_COLUMN);

export function BookingsTableHeader({ columns = BOOKING_COLUMNS }: { columns?: ReadonlyArray<BookingColumn> }) {
  return (
    <TableHeader>
      <TableRow>
        {columns.map((column) => (
          <TableHead key={column.label} className={column.className}>{column.label}</TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}

export default function BookingsTable({
  rows,
  footer,
  isLoading = false,
  pageSize = 10,
  onOpenDetail,
  downloadsByBooking,
  showHost = true,
  containerClassName,
}: Props) {
  const columns = bookingColumns(showHost);
  return (
    rows.length > 0 || isLoading ? (
      <Table footer={footer} containerClassName={containerClassName}>
        <BookingsTableHeader columns={columns} />
        <TableBody>
          {isLoading ? (
            <TableSkeletonRows rows={Math.min(pageSize, 10)} columns={columns.length} />
          ) : (
            rows.map((booking) => {
              const status = bookingStatus(booking);

              return (
                <TableRow key={booking.id}>
                  <TableCell className="whitespace-nowrap font-mono text-xs font-semibold text-foreground">
                    {booking.bookingId}
                  </TableCell>
                  <TableCell>
                    <TableCellText className="max-w-50" primary={booking.studioName} secondary={booking.studioLocation} />
                  </TableCell>
                  <TableCell>
                    <TableCellText className="max-w-40" primary={booking.customerName} />
                  </TableCell>
                  {showHost && (
                    <TableCell>
                      <TableCellText className="max-w-40" primary={booking.ownerName} />
                    </TableCell>
                  )}
                  <TableCell className="whitespace-nowrap">
                    <div className="text-xs font-medium text-foreground">{formatShortDate(booking.startDate)}</div>
                    <div className="text-xs text-muted-foreground">{booking.startTime} - {booking.endTime}</div>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap font-medium text-foreground">
                    {formatINR(booking.amount)}
                  </TableCell>
                  <TableCell className="text-center whitespace-nowrap">
                    <CompactPill label={status.label} variant={status.variant} />
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <RowActions ariaLabel={`Actions for ${booking.bookingId}`} actions={bookingActions(booking, onOpenDetail, downloadsByBooking)} />
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    ) : <EmptyTable label="No bookings found." />
  );
}
