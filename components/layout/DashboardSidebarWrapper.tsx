"use client";

import { usePathname } from "next/navigation";
import React from "react";

import Sidebar from "@/components/layout/Sidebar";

export default function DashboardSidebarWrapper({
    children,
    isOwner,
}: {
    children: React.ReactNode;
    isOwner: boolean;
}) {
    const pathname = usePathname();

    let showSidebar = false;
    let menuType: "profile" | "main" = "profile";
    let listingId: string | undefined = undefined;

    const profilePaths = [
        "/dashboard/profile",
        "/dashboard/payments",
        "/dashboard/transactions",
        "/dashboard/referral",
        "/dashboard/settings",
    ];

    if (profilePaths.includes(pathname)) {
        showSidebar = true;
        menuType = "profile";
    } else if (
        pathname.startsWith("/dashboard/properties/") &&
        pathname !== "/dashboard/properties"
    ) {
        showSidebar = true;
        menuType = "main";
        // Extract listingId from pathname
        const pathParts = pathname.split("/");
        listingId = pathParts[pathParts.length - 1];
    }

    return (
        <div className="mx-auto flex min-h-0 w-full max-w-360 flex-1 flex-col px-4 max-md:has-[[data-mobile-immersive]]:px-0! sm:px-8 md:flex-row">
            {showSidebar && (
                <React.Suspense fallback={<div className="min-w-56 max-md:hidden" />}>
                    <Sidebar
                        menuType={menuType}
                        isOwner={isOwner}
                        listingId={listingId}
                    />
                </React.Suspense>
            )}
            <div
                className={`flex min-h-0 min-w-0 flex-col flex-1 w-full gap-8 border-border overflow-hidden ${
                    showSidebar ? "pt-5 pb-6 md:pl-6 md:pt-8 md:border-l" : "py-5 max-md:has-[[data-mobile-immersive]]:py-0! sm:py-8"
                }`}
            >
                {children}
            </div>
        </div>
    );
}
