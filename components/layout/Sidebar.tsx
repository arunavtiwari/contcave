"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import React from "react";
import { FaArrowUpRightDots } from "react-icons/fa6";

import Button from "@/components/ui/Button";
import { NavTabs } from "@/components/ui/NavTabs";
import { MAIN_SIDEBAR_ITEMS, PROFILE_SIDEBAR_ITEMS } from "@/constants/navigation";

interface SidebarProps {
    listingId?: string;
    menuType?: "main" | "profile";
    isOwner?: boolean;
}

const Sidebar: React.FC<SidebarProps> = React.memo(({ listingId, menuType = "main", isOwner }) => {
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const currentTab = searchParams.get("tab") || MAIN_SIDEBAR_ITEMS[0].tab;

    const items = React.useMemo(() => {
        return (menuType === "main" ? MAIN_SIDEBAR_ITEMS : PROFILE_SIDEBAR_ITEMS)
            .filter((item) => (!item.ownerOnly || isOwner) && (!item.customerOnly || !isOwner))
            .map((item) => ({
                ...item,
                href: item.tab ? `?tab=${encodeURIComponent(item.tab)}` : item.href || "#",
                isActive: item.tab ? currentTab === item.tab : pathname === item.href,
            }));
    }, [menuType, isOwner, currentTab, pathname]);

    const activeName = items.find((item) => item.isActive)?.name ?? "";

    return (
        <>
            <div className="pt-4 md:hidden">
                <NavTabs
                    ariaLabel="Account"
                    activeId={activeName}
                    items={items.map(({ name, href }) => ({ id: name, label: name, href }))}
                    className="w-full *:grow"
                />
            </div>
            <aside className="sticky top-(--nav-h) flex h-fit min-w-56 flex-col bg-background py-6 pr-4 max-md:hidden">
                <nav>
                    <ul className="flex flex-col gap-2">
                        {items.map((item) => (
                            <li key={item.name}>
                                <Link
                                    href={item.href}
                                    scroll={false}
                                    aria-current={item.isActive ? "page" : undefined}
                                    className={`flex items-center gap-3 rounded-full px-4 py-3 text-sm transition-colors hover:bg-muted ${item.isActive ? "bg-muted font-semibold text-foreground" : "font-medium text-muted-foreground hover:text-foreground"}`}
                                >
                                    <span className="shrink-0">{item.icon}</span>
                                    <span className="whitespace-nowrap">{item.name}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </nav>

                {menuType === "main" && (
                    <>
                        <div className="mt-5">
                            <Button
                                label="Check bookings"
                                href="/dashboard/reservations"
                                variant="default"
                                rounded
                                icon={FaArrowUpRightDots}
                            />
                        </div>

                        {listingId && (
                            <div className="mt-5">
                                <Button
                                    label="Preview"
                                    href={`/studio/${listingId}`}
                                    target="_blank"
                                    variant="outline"
                                    rounded
                                    icon={FaArrowUpRightDots}
                                />
                            </div>
                        )}
                    </>
                )}
            </aside>
        </>
    );
});

Sidebar.displayName = 'Sidebar';

export default Sidebar;
