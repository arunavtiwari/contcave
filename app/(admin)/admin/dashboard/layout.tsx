import { Metadata } from "next";
import React from "react";

import AdminSidebar from "@/components/admin/AdminSidebar";
import { requireAdminPage } from "@/lib/admin/guard";

export const metadata: Metadata = {
    title: "Dashboard",
    description: "Contcave Admin Dashboard",
    robots: {
        index: false,
        follow: false,
    },
};

export default async function AdminLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const currentUser = await requireAdminPage();

    return (
        <div className="flex min-h-dvh flex-col bg-neutral-50/60 md:h-dvh md:flex-row">
            <AdminSidebar role={currentUser.role} />
            <main className="flex min-w-0 flex-1 flex-col overflow-y-auto p-4 md:p-5">
                <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col">
                    {children}
                </div>
            </main>
        </div>
    );
}
