import type { ReactNode } from "react";
import { FiExternalLink } from "react-icons/fi";

import type { AdminBookingRow } from "@/app/actions/adminBookingActions";
import BookingDownloadsMenu from "@/components/admin/bookings/BookingDownloadsMenu";
import { bookingStatus, CompactPill, PdfActions } from "@/components/admin/bookings/shared";
import Button from "@/components/ui/Button";
import {
  EmptyTable,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableSkeletonRows,
} from "@/components/ui/Table";
import Tooltip from "@/components/ui/Tooltip";
import type { BookingDownload } from "@/lib/admin/bookingDownloads";
import { formatINR, formatISTDate } from "@/lib/utils";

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

export const bookingColumns = (showHost: boolean) =>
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
                  <TableCell className="max-w-50">
                    <Tooltip content={booking.studioName}>
                      <div className="truncate font-medium text-foreground">{booking.studioName}</div>
                    </Tooltip>
                    <div className="truncate text-xs text-muted-foreground">{booking.studioLocation}</div>
                  </TableCell>
                  <TableCell className="max-w-40">
                    <Tooltip content={booking.customerName}>
                      <div className="truncate font-medium text-foreground">{booking.customerName}</div>
                    </Tooltip>
                  </TableCell>
                  {showHost && (
                    <TableCell className="max-w-40">
                      <Tooltip content={booking.ownerName}>
                        <div className="truncate text-muted-foreground">{booking.ownerName}</div>
                      </Tooltip>
                    </TableCell>
                  )}
                  <TableCell className="whitespace-nowrap">
                    <div className="text-xs font-medium text-foreground">{formatISTDate(booking.startDate)}</div>
                    <div className="text-xs text-muted-foreground">{booking.startTime} - {booking.endTime}</div>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap font-medium text-foreground">
                    {formatINR(booking.amount)}
                  </TableCell>
                  <TableCell className="text-center whitespace-nowrap">
                    <CompactPill label={status.label} variant={status.variant} />
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5">
                      {downloadsByBooking ? (
                        <BookingDownloadsMenu bookingRef={booking.bookingId} downloads={downloadsByBooking[booking.id] ?? []} />
                      ) : booking.customerInvoiceUrl ? (
                        <PdfActions href={booking.customerInvoiceUrl} label="customer invoice" />
                      ) : null}
                      <Button
                        icon={FiExternalLink}
                        isIconOnly
                        outline
                        aria-label="View booking details"
                        tooltip="View details"
                        onClick={() => onOpenDetail(booking)}
                      />
                    </div>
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
