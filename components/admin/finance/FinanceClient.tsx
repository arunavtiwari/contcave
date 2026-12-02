"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FiAlertTriangle, FiDownload, FiFilter, FiPlus, FiSettings } from "react-icons/fi";
import { toast } from "sonner";

import { type FinanceTabData, getFinanceCsvAction, getFinanceZipCountAction } from "@/app/actions/adminFinanceActions";
import AdminFilterBar from "@/components/admin/AdminFilterBar";
import AdminPage from "@/components/admin/AdminPage";
import AdminTabs from "@/components/admin/AdminTabs";
import EditOwnerModal from "@/components/admin/EditOwnerModal";
import CreditNoteModal from "@/components/admin/finance/CreditNoteModal";
import { downloadRegister } from "@/components/admin/finance/downloadRegister";
import { FINANCE_COLUMNS, FINANCE_MONTH_CLASS } from "@/components/admin/finance/financeColumns";
import FinanceTableHeader from "@/components/admin/finance/FinanceTableHeader";
import FinanceTableRows, { type StatementView } from "@/components/admin/finance/FinanceTableRows";
import RecordReversalModal from "@/components/admin/finance/RecordReversalModal";
import StatementModal from "@/components/admin/finance/StatementModal";
import TcsGstinsModal from "@/components/admin/finance/TcsGstinsModal";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/DropdownMenu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import SearchInput from "@/components/ui/SearchInput";
import Select, { type SelectOption } from "@/components/ui/Select";
import { EmptyTable, Table, TableBody, TablePagination, TableSkeletonRows } from "@/components/ui/Table";
import type { FinanceDocumentRow } from "@/lib/admin/financeDocuments";
import {
    activeFilterCount,
    CUSTOMER_DOCUMENT_KINDS,
    FINANCE_PATH,
    FINANCE_TABS,
    type FinanceFilters,
    financeQuery,
    type FinanceTab,
    OWNER_GST_FILTERS,
    PAYOUT_STATUS_FILTERS,
} from "@/lib/admin/financeFilters";
import { ADMIN_PAGE_SIZES } from "@/lib/admin/pagination";
import { downloadCsv } from "@/lib/csv";

type Options = { owners: SelectOption[]; studios: SelectOption[]; sellers: SelectOption[] };

type Props = {
    filters: FinanceFilters;
    data: FinanceTabData;
    options: Options;
    financialYear: string;
    monthOptions: SelectOption[];
    canCreateCreditNotes: boolean;
    canEditOwners: boolean;
};

const toOptions = (labels: Record<string, string>): SelectOption[] => Object.entries(labels).map(([value, label]) => ({ value, label }));

const KIND_OPTIONS = toOptions(Object.fromEntries(Object.entries(CUSTOMER_DOCUMENT_KINDS).map(([value, kind]) => [value, kind.label])));
const GST_OPTIONS = toOptions(OWNER_GST_FILTERS);
const STATUS_OPTIONS = toOptions(PAYOUT_STATUS_FILTERS);

type FilterKey = "type" | "seller" | "owner" | "studio" | "gst" | "status";

const FILTERS_BY_TAB: Record<FinanceTab, FilterKey[]> = {
    documents: ["type", "seller", "owner", "studio"],
    ownerDocuments: ["gst", "owner"],
    settlements: ["status", "owner", "studio"],
    statements: ["owner"],
    gstinMismatch: [],
    missingPan: [],
    gstThreshold: [],
};

const SEARCH_TABS: FinanceTab[] = ["documents", "ownerDocuments"];
const ZIP_LISTS: Partial<Record<FinanceTab, "customer" | "owner">> = { documents: "customer", ownerDocuments: "owner" };

const EMPTY_LABELS: Record<FinanceTab, string> = {
    documents: "No customer documents match these filters.",
    ownerDocuments: "No owner documents match these filters.",
    settlements: "No payouts match these filters.",
    statements: "No owner was paid this month.",
    gstinMismatch: "Every GST studio's GSTIN matches its state.",
    missingPan: "Every non-GST owner has given a PAN.",
    gstThreshold: "No non-GST owner is near the GST registration threshold.",
};

export default function FinanceClient({ filters, data, options, financialYear, monthOptions, canCreateCreditNotes, canEditOwners }: Props) {
    const router = useRouter();
    const [isNavigating, startNavigation] = useTransition();
    const [isExporting, startExport] = useTransition();
    const [search, setSearch] = useState(filters.q ?? "");
    const [statement, setStatement] = useState<StatementView | null>(null);
    const [editOwnerId, setEditOwnerId] = useState<string | null>(null);
    const [creditNoteOpen, setCreditNoteOpen] = useState(false);
    const [tcsGstinsOpen, setTcsGstinsOpen] = useState(false);
    const [reversalDocument, setReversalDocument] = useState<FinanceDocumentRow | null>(null);

    const query = (overrides: Partial<Record<keyof FinanceFilters, string | number | undefined>> = {}) =>
        financeQuery({ ...filters, ...overrides });
    const hrefFor = (overrides: Parameters<typeof query>[0]) => `${FINANCE_PATH}?${query(overrides)}`;
    const navigate = (overrides: Parameters<typeof query>[0]) =>
        startNavigation(() => router.push(hrefFor({ page: 1, ...overrides }), { scroll: false }));

    const filterOptions: Record<FilterKey, { label: string; placeholder: string; options: SelectOption[] }> = {
        type: { label: "Document type", placeholder: "All types", options: KIND_OPTIONS },
        seller: { label: "Seller GSTIN", placeholder: "All sellers", options: options.sellers },
        owner: { label: "Owner", placeholder: "All owners", options: options.owners },
        studio: { label: "Studio", placeholder: "All studios", options: options.studios },
        gst: { label: "GST status", placeholder: "Any GST status", options: GST_OPTIONS },
        status: { label: "Payout status", placeholder: "Any status", options: STATUS_OPTIONS },
    };
    const tabFilters = FILTERS_BY_TAB[filters.tab];
    const filterCount = activeFilterCount(filters);
    const zipList = ZIP_LISTS[filters.tab];
    const notice = data.kind === "gstinMismatch" && !isNavigating ? data.notice : null;

    const exportCsv = () => startExport(async () => {
        const res = await getFinanceCsvAction({ params: Object.fromEntries(new URLSearchParams(query())) });
        if (!res.success || !res.data) {
            toast.error(res.error || "Couldn't export this list");
            return;
        }
        const notice = "notice" in res.data ? res.data.notice : null;
        if (res.data.rows.length === 0 && !notice) {
            toast.info("There is nothing to export in this list");
            return;
        }
        downloadCsv(res.data.filename, res.data.rows as Array<Record<string, unknown>>, notice);
    });

    const downloadZip = (list: "customer" | "owner") => startExport(async () => {
        const params = Object.fromEntries(new URLSearchParams(query()));
        const res = await getFinanceZipCountAction({ params, list });
        if (!res.success || !res.data) {
            toast.error(res.error || "Couldn't prepare the ZIP");
            return;
        }
        if (res.data.message) {
            toast.error(res.data.message);
            return;
        }
        if (res.data.count === 0) {
            toast.info("There are no documents in this list");
            return;
        }
        window.location.assign(`/api/documents/finance/zip?list=${list}&${query()}`);
    });

    const exportRegister = () => startExport(() => downloadRegister(filters.month, filters.seller));

    return (
        <AdminPage
            toolbar={(
                <AdminFilterBar
                    tabs={(
                            <AdminTabs
                                activeId={filters.tab}
                                ariaLabel="Finance views"
                                onSelect={(tab) => navigate({ tab, type: undefined, seller: undefined, owner: undefined, studio: undefined, gst: undefined, status: undefined, q: undefined })}
                                items={FINANCE_TABS.map((tab) => ({
                                    id: tab.key,
                                    label: tab.label,
                                    href: `${FINANCE_PATH}?${financeQuery({ tab: tab.key, month: filters.month, pageSize: filters.pageSize })}`,
                                }))}
                            />
                    )}
                >
                            <div className={FINANCE_MONTH_CLASS}>
                                <Select<SelectOption>
                                    inputId="finance-month"
                                    aria-label="Month"
                                    size="sm"
                                    isSearchable={false}
                                    options={monthOptions}
                                    value={monthOptions.find((option) => option.value === filters.month) ?? null}
                                    onChange={(option) => option && navigate({ month: option.value })}
                                    isDisabled={isNavigating}
                                />
                            </div>
                            {tabFilters.length > 0 && (
                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button label={filterCount > 0 ? `Filters (${filterCount})` : "Filters"} icon={FiFilter} outline fit size="sm" />
                                    </PopoverTrigger>
                                    <PopoverContent className="flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-3 p-3">
                                        {tabFilters.map((key) => (
                                            <Select<SelectOption>
                                                key={key}
                                                inputId={`finance-filter-${key}`}
                                                label={filterOptions[key].label}
                                                placeholder={filterOptions[key].placeholder}
                                                size="sm"
                                                isClearable
                                                isSearchable={filterOptions[key].options.length > 8}
                                                options={filterOptions[key].options}
                                                value={filterOptions[key].options.find((option) => option.value === filters[key]) ?? null}
                                                onChange={(option) => navigate({ [key]: option?.value, ...(key === "owner" ? { studio: undefined } : {}) })}
                                                isDisabled={isNavigating}
                                            />
                                        ))}
                                        {filterCount > 0 && (
                                            <Button
                                                label="Clear filters"
                                                variant="link"
                                                size="sm"
                                                onClick={() => navigate(Object.fromEntries(tabFilters.map((key) => [key, undefined])))}
                                            />
                                        )}
                                    </PopoverContent>
                                </Popover>
                            )}
                    {SEARCH_TABS.includes(filters.tab) && (
                        <form
                            role="search"
                            className="sm:w-64"
                            onSubmit={(event) => {
                                event.preventDefault();
                                navigate({ q: search.trim() || undefined });
                            }}
                        >
                            <SearchInput
                                id="finance-search"
                                aria-label="Search documents"
                                placeholder="Number, booking or name"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                onClear={() => {
                                    setSearch("");
                                    navigate({ q: undefined });
                                }}
                            />
                        </form>
                    )}
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button label="Download" icon={FiDownload} outline fit size="sm" loading={isExporting} disabled={isNavigating} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                            <DropdownMenuItem label="This list as CSV" onSelect={exportCsv} />
                            {zipList && <DropdownMenuItem label="PDFs as ZIP" onSelect={() => downloadZip(zipList)} />}
                            <DropdownMenuItem label={filters.seller ? "Register CSV for this seller" : "Register CSV"} onSelect={exportRegister} />
                        </DropdownMenuContent>
                    </DropdownMenu>
                    {canEditOwners && <Button label="TCS GSTINs" icon={FiSettings} outline fit size="sm" onClick={() => setTcsGstinsOpen(true)} />}
                    {filters.tab === "documents" && canCreateCreditNotes && (
                        <Button label="New credit note" icon={FiPlus} fit size="sm" onClick={() => setCreditNoteOpen(true)} />
                    )}
                </AdminFilterBar>
            )}
        >
            {notice && (
                <Alert variant="warning">
                    <FiAlertTriangle aria-hidden />
                    <AlertTitle>Some owners weren&apos;t checked</AlertTitle>
                    <AlertDescription>{notice}</AlertDescription>
                </Alert>
            )}
            {data.rows.length === 0 && !isNavigating ? (
                <EmptyTable
                    label={notice ? "No mismatch among the owners checked." : EMPTY_LABELS[filters.tab]}
                    description={filters.tab === "gstThreshold" ? `Financial year ${financialYear}` : undefined}
                />
            ) : (
                <Table
                    footer={(
                        <TablePagination
                            page={filters.page}
                            pageSize={filters.pageSize}
                            total={data.total}
                            pageSizeOptions={[...ADMIN_PAGE_SIZES]}
                            label="rows"
                            hrefForPage={(page, pageSize) => hrefFor({ page, pageSize: pageSize ?? filters.pageSize })}
                            onPageChange={(page) => navigate({ page })}
                            onPageSizeChange={(pageSize) => navigate({ pageSize })}
                        />
                    )}
                >
                    <FinanceTableHeader tab={filters.tab} />
                    <TableBody>
                        {isNavigating ? (
                            <TableSkeletonRows rows={Math.min(filters.pageSize, 10)} columns={FINANCE_COLUMNS[filters.tab].length} />
                        ) : (
                            <FinanceTableRows
                                data={data}
                                tab={filters.tab}
                                handlers={{
                                    month: filters.month,
                                    canEditOwners,
                                    canRecordReversal: canCreateCreditNotes,
                                    onEditOwner: setEditOwnerId,
                                    onRecordReversal: setReversalDocument,
                                    onViewStatement: setStatement,
                                }}
                            />
                        )}
                    </TableBody>
                </Table>
            )}

            <StatementModal view={statement} month={filters.month} onClose={() => setStatement(null)} />
            {canEditOwners && <EditOwnerModal ownerId={editOwnerId} onClose={() => setEditOwnerId(null)} />}
            {creditNoteOpen && <CreditNoteModal onClose={() => setCreditNoteOpen(false)} />}
            {reversalDocument && <RecordReversalModal document={reversalDocument} onClose={() => setReversalDocument(null)} />}
            {tcsGstinsOpen && <TcsGstinsModal onClose={() => setTcsGstinsOpen(false)} />}
        </AdminPage>
    );
}
