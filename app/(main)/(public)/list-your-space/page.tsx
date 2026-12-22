import type { Metadata } from "next";

import getCurrentUser from "@/app/actions/getCurrentUser";
import ListSpaceLanding from "@/components/list-space/ListSpaceLanding";
import { socialMetadata } from "@/lib/seo";

const TITLE = "List Your Studio on ContCave";
const DESCRIPTION =
  "List your photo, video or podcast studio on ContCave for free. Get bookings from creators and brands, with payments, calendar and payouts after every booking handled for you." as const;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/list-your-space" },
  ...socialMetadata({ title: TITLE, description: DESCRIPTION, path: "/list-your-space" }),
};

export default async function ListYourSpacePage() {
  const currentUser = await getCurrentUser().catch(() => null);
  const videoUrl = process.env.LIST_YOUR_SPACE_VIDEO_URL?.trim() || undefined;
  return <ListSpaceLanding role={currentUser?.role ?? null} videoUrl={videoUrl} />;
}
