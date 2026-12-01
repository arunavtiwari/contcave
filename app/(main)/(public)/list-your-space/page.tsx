import type { Metadata } from "next";

import getCurrentUser from "@/app/actions/getCurrentUser";
import ListSpaceLanding from "@/components/list-space/ListSpaceLanding";
import { BRAND_NAME, OG_IMAGE, SITE_URL } from "@/lib/seo";

const TITLE = "List Your Studio on ContCave";
const DESCRIPTION =
  "List your photo, video or podcast studio on ContCave for free. Get bookings from creators and brands, with payments, calendar and payouts after every booking handled for you." as const;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/list-your-space" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/list-your-space`,
    siteName: BRAND_NAME,
    type: "website",
    images: [{ url: `${SITE_URL}${OG_IMAGE}`, width: 1200, height: 630, alt: TITLE }],
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    site: "@ContCave",
    images: [`${SITE_URL}${OG_IMAGE}`],
  },
  robots: { index: true, follow: true },
};

export default async function ListYourSpacePage() {
  const currentUser = await getCurrentUser().catch(() => null);
  const videoUrl = process.env.LIST_YOUR_SPACE_VIDEO_URL?.trim() || undefined;
  return <ListSpaceLanding role={currentUser?.role ?? null} videoUrl={videoUrl} />;
}
