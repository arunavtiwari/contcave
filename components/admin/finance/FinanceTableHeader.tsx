import { alignClass, FINANCE_COLUMNS } from "@/components/admin/finance/financeColumns";
import { TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import type { FinanceTab } from "@/lib/admin/financeFilters";

export default function FinanceTableHeader({ tab }: { tab: FinanceTab }) {
    return (
        <TableHeader>
            <TableRow>
                {FINANCE_COLUMNS[tab].map((column) => (
                    <TableHead key={column.label} className={alignClass(column.align)}>
                        {column.label}
                    </TableHead>
                ))}
            </TableRow>
        </TableHeader>
    );
}
