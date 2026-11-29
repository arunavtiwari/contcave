import { FINANCE_OWNER_COLUMNS } from "@/components/admin/bookings/financeLayout";
import { TableHead, TableHeader, TableRow } from "@/components/ui/Table";

export default function FinanceOwnerHeader() {
    return (
        <TableHeader>
            <TableRow>
                {FINANCE_OWNER_COLUMNS.map((column, index) => (
                    <TableHead key={index} className={column.className}>
                        {column.label || <span className="sr-only">Show bookings</span>}
                    </TableHead>
                ))}
            </TableRow>
        </TableHeader>
    );
}
