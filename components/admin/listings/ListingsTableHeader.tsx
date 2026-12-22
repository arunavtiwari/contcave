import { LISTING_COLUMNS, type ListingSort, type ListingSortField, type ListingView } from "@/components/admin/listings/listingsView";
import { TableHead, TableHeader, TableRow } from "@/components/ui/Table";

type Props = { view: ListingView; sort?: ListingSort; onSort?: (field: ListingSortField) => void };

export default function ListingsTableHeader({ view, sort, onSort }: Props) {
    return (
        <TableHeader>
            <TableRow>
                {LISTING_COLUMNS[view].map(({ label, className, sort: field }) => (
                    <TableHead
                        key={label}
                        className={className}
                        sortable={Boolean(field && onSort)}
                        sortDirection={field && sort?.field === field ? sort.direction : false}
                        onSort={field && onSort ? () => onSort(field) : undefined}
                    >
                        {label}
                    </TableHead>
                ))}
            </TableRow>
        </TableHeader>
    );
}
