import { Suspense } from "react";

import { AdminPageSkeleton } from "@/components/admin/AdminPage";
import AdminTableSkeleton from "@/components/admin/AdminTableSkeleton";
import SpotDashboardClient from "@/components/admin/spot/SpotDashboardClient";
import SpotTableHeader from "@/components/admin/spot/SpotTableHeader";
import { requireAdminPage } from "@/lib/admin/guard";
import { type AdminPageQuery, parseAdminPage } from "@/lib/admin/pagination";
import { getSpotDashboard } from "@/lib/admin/spotDashboard";
import { resolveSpotRange, resolveSpotTab, SPOT_COLUMNS, SPOT_TABS, type SpotRange, type SpotTab } from "@/lib/admin/spotRanges";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Spot",
  description: "Spot assistant switch, usage and AI spend",
};

type SearchParams = { days?: string; tab?: string; page?: string; pageSize?: string };

function SpotSkeleton({ tab }: { tab: SpotTab }) {
  const columns = SPOT_COLUMNS[tab];
  return (
    <AdminPageSkeleton
      label="Loading Spot"
      stats={{ count: 4, columns: 4, subtext: true }}
      toolbar={{ tabs: SPOT_TABS.length, controls: ["w-full sm:w-44", "w-32"] }}
    >
      <AdminTableSkeleton label="rows" header={<SpotTableHeader columns={columns} />} columns={columns.length} />
    </AdminPageSkeleton>
  );
}

async function SpotData({ days, tab, page }: { days: SpotRange; tab: SpotTab; page: AdminPageQuery }) {
  const data = await getSpotDashboard(days, tab === "handoffs" ? page : { ...page, page: 1 });
  return <SpotDashboardClient data={data} tab={tab} {...page} />;
}

export default async function AdminSpotPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAdminPage("spot.manage");
  const params = await searchParams;
  const tab = resolveSpotTab(params.tab);

  return (
    <Suspense fallback={<SpotSkeleton tab={tab} />}>
      <SpotData days={resolveSpotRange(params.days)} tab={tab} page={parseAdminPage(params)} />
    </Suspense>
  );
}
