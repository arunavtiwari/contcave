import { type ReactNode, useState } from "react";
import { FiChevronRight } from "react-icons/fi";

import type { AdminPayoutRow } from "@/app/actions/adminBookingActions";
import { CompactPill, MutedDash } from "@/components/admin/bookings/shared";
import PayoutBreakdownTable from "@/components/admin/PayoutBreakdownTable";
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
import { cn, formatINR } from "@/lib/utils";

const COLUMN_COUNT = 7;

type Props = {
  rows: AdminPayoutRow[];
  footer: ReactNode;
  isLoading: boolean;
  pageSize: number;
  canManage: boolean;
  onMarkPaid: (payout: AdminPayoutRow) => void;
};

function PayoutRow({ payout, canManage, onMarkPaid }: { payout: AdminPayoutRow; canManage: boolean; onMarkPaid: Props["onMarkPaid"] }) {
  const [open, setOpen] = useState(false);
  const breakdown = payout.breakdown;
  const detailsId = `payout-${payout.id}-breakdown`;
  const toggle = () => setOpen((value) => !value);

  return (
    <>
      <TableRow
        data-state={open ? "selected" : undefined}
        className={cn("align-top", breakdown && "cursor-pointer")}
        onClick={breakdown ? (event) => {
          if ((event.target as HTMLElement).closest("a, button")) return;
          toggle();
        } : undefined}
      >
        <TableCell className="w-12 pr-0">
          {breakdown ? (
            <button
              type="button"
              onClick={toggle}
              aria-expanded={open}
              aria-controls={detailsId}
              aria-label={`${open ? "Hide" : "Show"} payout breakdown for ${payout.bookingId || payout.id}`}
              className="flex size-8 items-center justify-center rounded-md border border-transparent text-muted-foreground outline-none focus-visible:border-foreground pointer-coarse:size-11"
            >
              <FiChevronRight size={16} aria-hidden="true" className={cn("transition-transform", open && "rotate-90")} />
            </button>
          ) : null}
        </TableCell>
        <TableCell className="font-mono text-xs">{payout.bookingId || payout.id}</TableCell>
        <TableCell className="max-w-40">
          <Tooltip content={payout.ownerName}>
            <div className="truncate">{payout.ownerName}</div>
          </Tooltip>
        </TableCell>
        <TableCell className="max-w-50">
          <Tooltip content={payout.studioName}>
            <div className="truncate">{payout.studioName}</div>
          </Tooltip>
        </TableCell>
        <TableCell className="text-xs">{payout.vendorConfigured ? "Configured" : <MutedDash title="Vendor is not configured" />}</TableCell>
        <TableCell className="text-right tabular-nums">{formatINR(payout.payoutAmount || 0)}</TableCell>
        <TableCell className="text-center">
          <div className="flex flex-col items-center gap-1.5">
            <CompactPill label={payout.payoutDoneAt ? "Done" : payout.payoutSplitAt ? "Split" : "Pending"} variant={payout.payoutDoneAt ? "success" : "warning"} />
            {canManage && !payout.payoutDoneAt && !payout.payoutSplitAt && payout.status === "SUCCESS" && (
              <Button variant="link" size="sm" className="text-xs" onClick={() => onMarkPaid(payout)} label="Mark paid" />
            )}
          </div>
        </TableCell>
      </TableRow>
      {open && breakdown && (
        <TableRow id={detailsId} className="hover:bg-transparent">
          <TableCell colSpan={COLUMN_COUNT} className="bg-neutral-50 p-3">
            <div className="sticky left-3 w-[calc(100vw-3.5rem)] md:w-[calc(100vw-19rem)]">
              <PayoutBreakdownTable breakdown={breakdown} v2={payout.v2} />
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

export default function PayoutsTable({ rows, footer, isLoading, pageSize, canManage, onMarkPaid }: Props) {
  return (
    rows.length > 0 || isLoading ? (
      <Table footer={footer}>
        <TableHeader>
          <TableRow>
            <TableHead className="w-12 pr-0"><span className="sr-only">Breakdown</span></TableHead>
            <TableHead>Booking</TableHead>
            <TableHead>Owner</TableHead>
            <TableHead>Studio</TableHead>
            <TableHead>Vendor</TableHead>
            <TableHead className="text-right">Payout</TableHead>
            <TableHead className="text-center">Split</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading ? (
            <TableSkeletonRows rows={Math.min(pageSize, 10)} columns={COLUMN_COUNT} />
          ) : (
            rows.map((payout) => <PayoutRow key={payout.id} payout={payout} canManage={canManage} onMarkPaid={onMarkPaid} />)
          )}
        </TableBody>
      </Table>
    ) : <EmptyTable label="No payouts found." />
  );
}
