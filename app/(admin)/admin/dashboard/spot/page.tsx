import SpotDashboardClient from "@/components/admin/spot/SpotDashboardClient";
import { requireAdminPage } from "@/lib/admin/guard";
import { getSpotDashboard } from "@/lib/admin/spotDashboard";
import { resolveSpotRange } from "@/lib/admin/spotRanges";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Spot",
  description: "Spot assistant switch, usage and AI spend",
};

export default async function AdminSpotPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await requireAdminPage("spot.manage");
  const { days } = await searchParams;
  const data = await getSpotDashboard(resolveSpotRange(days));
  return <SpotDashboardClient data={data} />;
}
