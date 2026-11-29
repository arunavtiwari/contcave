import { TableHead, TableHeader, TableRow } from "@/components/ui/Table";

export const USER_COLUMNS = ["User", "Phone", "Role", "Joined", "Actions"] as const;

export default function UsersTableHeader() {
  return (
    <TableHeader>
      <TableRow>
        {USER_COLUMNS.map((column) => (
          <TableHead key={column} className={column === "Actions" ? "text-right" : column === "Role" ? "text-center" : undefined}>{column}</TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}
