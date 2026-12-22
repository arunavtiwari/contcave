import type { ReactNode } from "react";
import { FiDownload, FiEye, FiRefreshCw } from "react-icons/fi";

import type { AdminDocumentRow } from "@/app/actions/adminBookingActions";
import { CompactPill, documentDelivery, MutedDash } from "@/components/admin/bookings/shared";
import RowActions, { type RowAction } from "@/components/ui/RowActions";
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
import { documentTypeLabel } from "@/lib/admin/documentLabels";
import { formatINR, formatISTDateTime } from "@/lib/utils";

const COLUMNS = ["Document", "Type", "Recipient", "Issued", "Amount", "Delivery", "Actions"] as const;

type Props = {
  rows: AdminDocumentRow[];
  footer?: ReactNode;
  isLoading: boolean;
  pageSize: number;
  emptyLabel: string;
  canManage: boolean;
  pendingId: string | null;
  onRetry: (document: AdminDocumentRow) => void;
};

function documentActions(document: AdminDocumentRow, canManage: boolean, onRetry: Props["onRetry"]): RowAction[] {
  return [
    ...(document.url
      ? [
          { label: "View PDF", icon: FiEye, href: document.url },
          { label: "Download PDF", icon: FiDownload, href: `${document.url}?download=1` },
        ]
      : []),
    ...(canManage && document.problem === "generation" && document.kind !== "refundPending" ? [{ label: document.kind === "refundRefused" ? "Refund again" : "Generate again", icon: FiRefreshCw, onSelect: () => onRetry(document) }] : []),
    ...(canManage && document.problem !== "generation" && !document.emailSentAt ? [{ label: "Retry email", icon: FiRefreshCw, onSelect: () => onRetry(document) }] : []),
  ];
}

export default function DocumentsTable({ rows, footer, isLoading, pageSize, emptyLabel, canManage, pendingId, onRetry }: Props) {
  if (rows.length === 0 && !isLoading) return <EmptyTable label={emptyLabel} />;

  return (
    <Table footer={footer}>
      <TableHeader>
        <TableRow>
          {COLUMNS.map((column) => (
            <TableHead key={column} className={column === "Amount" || column === "Actions" ? "text-right" : column === "Delivery" ? "text-center" : undefined}>
              {column}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {isLoading ? (
          <TableSkeletonRows rows={Math.min(pageSize, 10)} columns={COLUMNS.length} />
        ) : (
          rows.map((document) => {
            const delivery = documentDelivery(document);
            return (
              <TableRow key={`${document.kind}-${document.id}`} className="align-top">
                <TableCell>
                  <div className="truncate font-mono text-xs">{document.number}</div>
                  {document.bookingId ? <div className="mt-1 truncate text-xs text-muted-foreground">{document.bookingId}</div> : null}
                </TableCell>
                <TableCell>{documentTypeLabel(document.documentType)}</TableCell>
                <TableCell>
                  <Tooltip content={document.recipientName}>
                    <div className="truncate">{document.recipientName}</div>
                  </Tooltip>
                </TableCell>
                <TableCell>{document.issuedAt ? formatISTDateTime(document.issuedAt) : <MutedDash title="Issue date unavailable" />}</TableCell>
                <TableCell className="text-right">{formatINR(document.amount)}</TableCell>
                <TableCell className="text-center">
                  <div className="flex flex-col items-center gap-1 text-center">
                    <CompactPill label={delivery.label} variant={delivery.variant} />
                    {document.emailError ? (
                      <Tooltip content={document.emailError}>
                        <span className="max-w-30 truncate text-xs text-danger-text">{document.emailError}</span>
                      </Tooltip>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <RowActions
                    ariaLabel={`Actions for ${document.number}`}
                    emptyTooltip="No actions"
                    disabled={pendingId === document.id}
                    actions={documentActions(document, canManage, onRetry)}
                  />
                </TableCell>
              </TableRow>
            );
          })
        )}
      </TableBody>
    </Table>
  );
}
