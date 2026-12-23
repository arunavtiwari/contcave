import type { Metadata } from "next";
import { redirect } from "next/navigation";

import getCurrentUser from "@/app/actions/getCurrentUser";
import DashboardSidebarWrapper from "@/components/layout/DashboardSidebarWrapper";
import { isOwner } from "@/lib/user/permissions";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
};

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const currentUser = await getCurrentUser();
  if (!currentUser) redirect("/");

  return (
    <div
      data-calendar-connected={currentUser.googleCalendarConnected || undefined}
      className="flex min-h-screen flex-col bg-background pt-(--nav-h) max-md:has-[[data-mobile-immersive]]:h-[calc(100dvh-var(--vv-bottom,0px))] lg:has-[[data-fill-viewport]]:h-dvh"
    >
      <DashboardSidebarWrapper isOwner={isOwner(currentUser?.role)}>
        {children}
      </DashboardSidebarWrapper>
    </div>
  );
}
