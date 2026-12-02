import React, { Suspense } from "react";

import { getFinancePageData } from "@/app/actions/adminFinanceActions";
import { AdminPageSkeleton } from "@/components/admin/AdminPage";
import FinanceClient from "@/components/admin/finance/FinanceClient";
import { FINANCE_COLUMNS, FINANCE_MONTH_CLASS } from "@/components/admin/finance/financeColumns";
import FinanceTableHeader from "@/components/admin/finance/FinanceTableHeader";
import { Table, TableBody, TablePagination, TableSkeletonRows } from "@/components/ui/Table";
import { FINANCE_TABS, parseFinanceFilters } from "@/lib/admin/financeFilters";
import { currentMonthKey } from "@/lib/admin/financeMonth";
import { requireAdminPage } from "@/lib/admin/guard";

export const dynamic = "force-dynamic";

export const metadata = {
    title: "Finance",
};

type SearchParams = Record<string, string | string[] | undefined>;

async function FinanceData({ params }: { params: SearchParams }) {
    const data = await getFinancePageData(params);
    return <FinanceClient {...data} />;
}

export default async function AdminFinancePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    await requireAdminPage("documents.view");
    const params = await searchParams;
    const { tab } = parseFinanceFilters(params, currentMonthKey());
    const hasFilters = ["documents", "ownerDocuments", "settlements", "statements"].includes(tab);
    const searches = tab === "documents" || tab === "ownerDocuments";

    return (
        <Suspense
            key={JSON.stringify(params)}
            fallback={(
                <AdminPageSkeleton
                    label="Loading finance"
                    toolbar={{
                        tabs: FINANCE_TABS.length,
                        controls: [FINANCE_MONTH_CLASS, ...(hasFilters ? ["w-24"] : []), ...(searches ? ["w-full sm:w-64"] : []), "w-28", ...(tab === "documents" ? ["w-36"] : [])],
                    }}
                >
                    <Table footer={<TablePagination page={1} pageSize={10} total={0} label="rows" className="pointer-events-none opacity-50" />}>
                        <FinanceTableHeader tab={tab} />
                        <TableBody>
                            <TableSkeletonRows rows={10} columns={FINANCE_COLUMNS[tab].length} />
                        </TableBody>
                    </Table>
                </AdminPageSkeleton>
            )}
        >
            <FinanceData params={params} />
        </Suspense>
    );
}
