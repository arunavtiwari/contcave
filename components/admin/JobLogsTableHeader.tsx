import { TableHead, TableHeader, TableRow } from "@/components/ui/Table";

export const JOB_LOG_TABLE_CLASS = "min-w-230 table-fixed";

export const JOB_LOG_COLUMNS = [
  { label: "Schedule / job", width: "w-50" },
  { label: "Status", width: "w-27.5", className: "text-center" },
  { label: "Summary of changes", width: "w-80" },
  { label: "Modified", width: "w-25", className: "text-center" },
  { label: "Executed at", width: "w-40" },
  { label: "Actions", width: "w-20", className: "text-right" },
] as const;

export default function JobLogsTableHeader() {
  return (
    <>
      <colgroup>
        {JOB_LOG_COLUMNS.map((column) => <col key={column.label} className={column.width} />)}
      </colgroup>
      <TableHeader>
        <TableRow>
          {JOB_LOG_COLUMNS.map((column) => (
            <TableHead key={column.label} className={"className" in column ? column.className : undefined}>{column.label}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
    </>
  );
}
