import SpotDashboardClient from "@/components/admin/spot/SpotDashboardClient";
import { requireAdminPage } from "@/lib/admin/guard";
import { getSpotDashboard } from "@/lib/admin/spotDashboard";
import { resolveSpotRange, resolveSpotTab } from "@/lib/admin/spotRanges";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Spot",
  description: "Spot assistant switch, usage and AI spend",
};

type SearchParams = { days?: string; tab?: string; page?: string; pageSize?: string };

export default async function AdminSpotPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAdminPage("spot.manage");
  const params = await searchParams;
  const tab = resolveSpotTab(params.tab);
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Number(params.pageSize) || 10;
  const data = await getSpotDashboard(resolveSpotRange(params.days), tab === "handoffs" ? { page, pageSize } : { page: 1, pageSize });
  return <SpotDashboardClient data={data} tab={tab} page={page} pageSize={pageSize} />;
}
