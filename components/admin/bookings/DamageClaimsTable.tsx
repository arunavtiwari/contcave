import type { ReactNode } from "react";
import { FiCheck, FiEye, FiX } from "react-icons/fi";

import { CompactPill } from "@/components/admin/bookings/shared";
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
import type { AdminDamageClaimRow } from "@/lib/admin/damageClaims";
import { formatINR, formatISTDateTime, formatStatus } from "@/lib/utils";

const COLUMNS = ["Booking", "Studio", "Owner", "Claim", "Submitted", "Amount", "Status", "Actions"] as const;

export type DamageClaimDecision = { claim: AdminDamageClaimRow; decision: "approve" | "reject" };

type Props = {
  rows: AdminDamageClaimRow[];
  footer: ReactNode;
  isLoading: boolean;
  pageSize: number;
  pendingId: string | null;
  onDecide: (decision: DamageClaimDecision) => void;
};

const STATUS_VARIANTS: Partial<Record<AdminDamageClaimRow["status"], "success" | "warning" | "destructive">> = {
  AWAITING_APPROVAL: "warning",
  PENDING_PAYMENT: "warning",
  PAID: "success",
  REJECTED: "destructive",
  CANCELLED: "destructive",
};

function claimActions(claim: AdminDamageClaimRow, onDecide: Props["onDecide"]): RowAction[] {
  return [
    { label: "View bill or quote", icon: FiEye, href: claim.proofUrl },
    ...(claim.status === "AWAITING_APPROVAL"
      ? [
          { label: "Approve and send link", icon: FiCheck, onSelect: () => onDecide({ claim, decision: "approve" }) },
          { label: "Reject", icon: FiX, destructive: true, onSelect: () => onDecide({ claim, decision: "reject" }) },
        ]
      : []),
  ];
}

export default function DamageClaimsTable({ rows, footer, isLoading, pageSize, pendingId, onDecide }: Props) {
  if (rows.length === 0 && !isLoading) return <EmptyTable label="No damage claims yet." />;

  return (
    <Table footer={footer}>
      <TableHeader>
        <TableRow>
          {COLUMNS.map((column) => (
            <TableHead key={column} className={column === "Amount" || column === "Actions" ? "text-right" : column === "Status" ? "text-center" : undefined}>
              {column}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {isLoading ? (
          <TableSkeletonRows rows={Math.min(pageSize, 10)} columns={COLUMNS.length} />
        ) : (
          rows.map((claim) => (
            <TableRow key={claim.id} className="align-top">
              <TableCell className="font-mono text-xs">{claim.bookingId}</TableCell>
              <TableCell className="max-w-48">
                <Tooltip content={claim.studioName}>
                  <div className="truncate">{claim.studioName}</div>
                </Tooltip>
              </TableCell>
              <TableCell className="max-w-40">
                <Tooltip content={claim.ownerName}>
                  <div className="truncate">{claim.ownerName}</div>
                </Tooltip>
              </TableCell>
              <TableCell className="max-w-60">
                <Tooltip content={claim.note || "No description"}>
                  <div className="truncate">{claim.note || "-"}</div>
                </Tooltip>
                {claim.rejectedReason ? <div className="mt-1 truncate text-xs text-danger-text">Rejected: {claim.rejectedReason}</div> : null}
              </TableCell>
              <TableCell>{formatISTDateTime(claim.createdAt)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatINR(claim.amount)}</TableCell>
              <TableCell className="text-center">
                <CompactPill label={formatStatus(claim.status)} variant={STATUS_VARIANTS[claim.status] ?? "secondary"} />
              </TableCell>
              <TableCell className="text-right">
                <RowActions
                  ariaLabel={`Actions for damage claim on ${claim.bookingId}`}
                  disabled={pendingId === claim.id}
                  actions={claimActions(claim, onDecide)}
                />
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}
