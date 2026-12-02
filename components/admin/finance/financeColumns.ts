import type { FinanceTab } from "@/lib/admin/financeFilters";

export const FINANCE_MONTH_CLASS = "w-full sm:w-44";

export type FinanceColumn = { label: string; align?: "right" | "center" };

const ACTIONS: FinanceColumn = { label: "Actions", align: "right" };

/** Column headings per Finance tab, shared by the tables and their loading skeleton so nothing shifts. */
export const FINANCE_COLUMNS: Record<FinanceTab, FinanceColumn[]> = {
    documents: [
        { label: "Document" },
        { label: "Type" },
        { label: "Customer" },
        { label: "Studio" },
        { label: "Seller GSTIN" },
        { label: "Issued" },
        { label: "Total", align: "right" },
        { label: "Delivery", align: "center" },
        ACTIONS,
    ],
    ownerDocuments: [
        { label: "Document" },
        { label: "Type" },
        { label: "Owner" },
        { label: "Issued" },
        { label: "Total", align: "right" },
        { label: "Delivery", align: "center" },
        ACTIONS,
    ],
    settlements: [
        { label: "Booking" },
        { label: "Owner" },
        { label: "Payout date" },
        { label: "Booking value + GST", align: "right" },
        { label: "Deductions", align: "right" },
        { label: "Net paid", align: "right" },
        { label: "Status", align: "center" },
        ACTIONS,
    ],
    statements: [
        { label: "Owner" },
        { label: "Payouts", align: "right" },
        { label: "Booking value + GST", align: "right" },
        { label: "Deductions", align: "right" },
        { label: "Net paid", align: "right" },
        { label: "Commission invoice" },
        { label: "Tie", align: "center" },
        ACTIONS,
    ],
    gstinMismatch: [
        { label: "Owner" },
        { label: "GSTIN state" },
        { label: "Studio" },
        { label: "Studio state" },
        ACTIONS,
    ],
    missingPan: [
        { label: "Owner" },
        { label: "Email" },
        { label: "Phone" },
        { label: "Studios", align: "right" },
        ACTIONS,
    ],
    gstThreshold: [
        { label: "Owner" },
        { label: "Studio state" },
        { label: "Threshold", align: "right" },
        { label: "Payouts this year", align: "right" },
        { label: "Share", align: "right" },
        ACTIONS,
    ],
};

export const alignClass = (align?: FinanceColumn["align"]) => (align === "right" ? "text-right" : align === "center" ? "text-center" : undefined);
