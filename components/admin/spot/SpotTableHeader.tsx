import { TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import type { SpotColumn } from "@/lib/admin/spotRanges";

export default function SpotTableHeader({ columns }: { columns: SpotColumn[] }) {
    return (
        <TableHeader>
            <TableRow>
                {columns.map((column) => (
                    <TableHead key={column.label} className={column.numeric ? "text-right" : undefined}>{column.label}</TableHead>
                ))}
            </TableRow>
        </TableHeader>
    );
}
