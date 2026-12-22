import type { ReactNode } from "react";

import { Table, TableBody, TablePagination, TableSkeletonRows } from "@/components/ui/Table";

const SKELETON_ROWS = 10;

type Props = { label: string; header: ReactNode; columns: number; className?: string };

export default function AdminTableSkeleton({ label, header, columns, className }: Props) {
  return (
    <Table
      className={className}
      footer={<TablePagination page={1} pageSize={SKELETON_ROWS} total={0} label={label} className="pointer-events-none opacity-50" />}
    >
      {header}
      <TableBody>
        <TableSkeletonRows rows={SKELETON_ROWS} columns={columns} />
      </TableBody>
    </Table>
  );
}
