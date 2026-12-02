import type { InvoiceDocumentType, PaymentVoucherType } from "@prisma/client";
import { z } from "zod";

import { resolveFinanceMonth } from "@/lib/admin/financeMonth";
import { parseAdminPage } from "@/lib/admin/pagination";

export const FINANCE_PATH = "/admin/dashboard/finance";

export const FINANCE_TABS = [
    { key: "documents", label: "Customer documents" },
    { key: "ownerDocuments", label: "Owner documents" },
    { key: "settlements", label: "Settlements" },
    { key: "statements", label: "Monthly statements" },
    { key: "gstinMismatch", label: "GSTIN mismatch" },
    { key: "missingPan", label: "Missing PAN" },
    { key: "gstThreshold", label: "GST threshold" },
] as const;

export type FinanceTab = (typeof FINANCE_TABS)[number]["key"];

/** Customer document kinds the list filters by, each mapped to the stored types it covers. */
export const CUSTOMER_DOCUMENT_KINDS = {
    taxInvoice: { label: "Tax invoices", invoiceTypes: ["CUSTOMER_STUDIO_TAX_INVOICE", "CUSTOMER_ARKANET_TAX_INVOICE"], voucherTypes: [] },
    supplementary: { label: "Supplementary invoices", invoiceTypes: ["SUPPLEMENTARY_INVOICE"], voucherTypes: [] },
    creditNote: { label: "Credit notes", invoiceTypes: ["CREDIT_NOTE"], voucherTypes: [] },
    receipt: { label: "Receipt vouchers", invoiceTypes: [], voucherTypes: ["RECEIPT_VOUCHER"] },
    refund: { label: "Refund vouchers", invoiceTypes: [], voucherTypes: ["REFUND_VOUCHER"] },
    damage: { label: "Damage receipts", invoiceTypes: [], voucherTypes: ["DAMAGE_RECEIPT"] },
} as const satisfies Record<string, { label: string; invoiceTypes: InvoiceDocumentType[]; voucherTypes: PaymentVoucherType[] }>;

type CustomerDocumentKind = keyof typeof CUSTOMER_DOCUMENT_KINDS;

export const OWNER_GST_FILTERS = { registered: "GST registered", unregistered: "Not GST registered" } as const;
export const PAYOUT_STATUS_FILTERS = { paid: "Paid", due: "Not paid yet" } as const;

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);

const filterSchema = z.object({
    tab: z.enum(FINANCE_TABS.map((tab) => tab.key) as [FinanceTab, ...FinanceTab[]]).catch("documents"),
    type: optional(z.enum(Object.keys(CUSTOMER_DOCUMENT_KINDS) as [CustomerDocumentKind, ...CustomerDocumentKind[]])),
    seller: optional(z.string().trim().toUpperCase().regex(/^[0-9A-Z]{15}$/)),
    owner: optional(objectId),
    studio: optional(objectId),
    gst: optional(z.enum(["registered", "unregistered"])),
    status: optional(z.enum(["paid", "due"])),
    q: optional(z.string().trim().min(1).max(80)),
});

export type FinanceFilters = z.output<typeof filterSchema> & { month: string; page: number; pageSize: number };

type RawParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Parses the Finance page's URL filters; anything invalid falls back to its default instead of failing. */
export function parseFinanceFilters(params: RawParams, currentMonth: string): FinanceFilters {
    const read = (key: string) => first(params[key]);
    const parsed = filterSchema.parse({
        tab: read("tab"),
        type: read("type"),
        seller: read("seller"),
        owner: read("owner"),
        studio: read("studio"),
        gst: read("gst"),
        status: read("status"),
        q: read("q"),
    });
    return {
        ...parsed,
        month: resolveFinanceMonth(read("month"), currentMonth),
        ...parseAdminPage({ page: read("page"), pageSize: read("pageSize") }),
    };
}

const FILTER_KEYS = ["tab", "month", "type", "seller", "owner", "studio", "gst", "status", "q", "page", "pageSize"] as const;

/** Query string for a set of filters, skipping empty values. */
export function financeQuery(filters: Partial<Record<(typeof FILTER_KEYS)[number], string | number | undefined>>) {
    const search = new URLSearchParams();
    for (const key of FILTER_KEYS) {
        const value = filters[key];
        if (value !== undefined && value !== "") search.set(key, String(value));
    }
    return search.toString();
}

/** The filters that narrow the current tab, besides month and search (the "Filters" button count). */
export function activeFilterCount(filters: FinanceFilters) {
    const byTab: Record<FinanceTab, Array<keyof FinanceFilters>> = {
        documents: ["type", "seller", "owner", "studio"],
        ownerDocuments: ["owner", "gst"],
        settlements: ["owner", "studio", "status"],
        statements: ["owner"],
        gstinMismatch: [],
        missingPan: [],
        gstThreshold: [],
    };
    return byTab[filters.tab].filter((key) => filters[key] !== undefined).length;
}
