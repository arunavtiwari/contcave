export const FINANCE_MONTH_FILTER_CLASS = "w-full sm:w-44";

export type FinanceOwnerColumn = { label: string; className?: string };

export const FINANCE_OWNER_COLUMNS: FinanceOwnerColumn[] = [
  { label: "", className: "w-12" },
  { label: "Owner" },
  { label: "Studios", className: "text-right" },
  { label: "Bookings", className: "text-right" },
  { label: "Total", className: "text-right" },
  { label: "GST status", className: "text-center" },
  { label: "Actions", className: "text-right" },
];
