import { TableHead, TableHeader, TableRow } from "@/components/ui/Table";

const OWNER_COLUMNS = [
  { label: "Owner" },
  { label: "Contact" },
  { label: "Verification", className: "text-center" },
  { label: "Studios", className: "text-center" },
  { label: "Bookings & GMV", className: "text-right" },
  { label: "Joined" },
  { label: "Actions", className: "text-right" },
];

export const OWNER_COLUMN_COUNT = OWNER_COLUMNS.length;

export default function OwnersTableHeader() {
  return (
    <TableHeader>
      <TableRow>
        {OWNER_COLUMNS.map(({ label, className }) => (
          <TableHead key={label} className={className}>{label}</TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}
