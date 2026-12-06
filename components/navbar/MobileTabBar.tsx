"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type MouseEvent, useState } from "react";
import type { IconType } from "react-icons";
import { FiCalendar, FiHeart, FiHome, FiSearch, FiUser, FiUserCheck } from "react-icons/fi";

import AccountSheet from "@/components/navbar/AccountSheet";
import LiquidGlass from "@/components/ui/LiquidGlass";
import useHideOnScroll from "@/hooks/useHideOnScroll";
import useUIStore from "@/hooks/useUIStore";
import { isOwner } from "@/lib/user/permissions";
import { cn } from "@/lib/utils";
import type { SafeUser } from "@/types/user";

type Tab = {
    label: string;
    icon: IconType;
    href?: string;
    isActive: (path: string) => boolean;
};

const ACCOUNT_PATHS = ["/dashboard/profile", "/dashboard/payments", "/dashboard/transactions", "/dashboard/referral", "/dashboard/settings"];

const HIDDEN_ON = ["/studio/", "/dashboard/chat/", "/dashboard/properties/", "/dashboard/payments/cashfree", "/pay/", "/payments/", "/auth/", "/forgot-password", "/reset-password", "/shortlist/"];

const startsWith = (href: string) => (path: string) => path === href || path.startsWith(`${href}/`);

const EXPLORE: Tab = { label: "Explore", icon: FiSearch, href: "/", isActive: (path) => path === "/" || startsWith("/studios")(path) };
const PROFILE: Tab = { label: "Profile", icon: FiUser, isActive: (path) => ACCOUNT_PATHS.some((href) => startsWith(href)(path)) };

function tabsFor(user: SafeUser | null | undefined): Tab[] {
    if (!user) {
        return [
            EXPLORE,
            { label: "Saved", icon: FiHeart, isActive: () => false },
            { label: "Log in", icon: FiUser, isActive: () => false },
        ];
    }
    if (isOwner(user.role)) {
        return [
            EXPLORE,
            { label: "Reservations", icon: FiUserCheck, href: "/dashboard/reservations", isActive: startsWith("/dashboard/reservations") },
            { label: "Studios", icon: FiHome, href: "/dashboard/properties", isActive: startsWith("/dashboard/properties") },
            PROFILE,
        ];
    }
    return [
        EXPLORE,
        { label: "Saved", icon: FiHeart, href: "/dashboard/favorites", isActive: startsWith("/dashboard/favorites") },
        { label: "Bookings", icon: FiCalendar, href: "/dashboard/bookings", isActive: startsWith("/dashboard/bookings") },
        PROFILE,
    ];
}

const TAB = "flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-full text-[11px] transition-colors duration-300";

function scrollToTopIfCurrent(event: MouseEvent<HTMLAnchorElement>, href: string, pathname: string) {
    if (href !== pathname) return;
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
}

export default function MobileTabBar({ currentUser }: { currentUser?: SafeUser | null }) {
    const pathname = usePathname() ?? "/";
    const onOpen = useUIStore((state) => state.onOpen);
    const [accountOpen, setAccountOpen] = useState(false);
    const scrolledAway = useHideOnScroll(pathname, !accountOpen);

    if (HIDDEN_ON.some((prefix) => pathname.startsWith(prefix))) return null;

    const tabs = tabsFor(currentUser);
    const activeIndex = tabs.findIndex(({ href, isActive }) => isActive(pathname) || (!href && !!currentUser && accountOpen));

    return (
        <>
            <nav
                data-mobile-tab-bar
                aria-label="Main"
                data-hidden={scrolledAway || undefined}
                className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-60 mx-auto max-w-md transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] data-hidden:translate-y-[calc(100%+1.5rem+env(safe-area-inset-bottom))] md:hidden"
            >
                <LiquidGlass className="relative rounded-full border border-foreground/10 [--lg-wash:0.78]">
                    <ul className="relative flex h-14 items-stretch p-1">
                        <li
                            aria-hidden="true"
                            className={cn(
                                "pointer-events-none absolute inset-y-1 left-1 rounded-full bg-foreground/10 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
                                activeIndex < 0 && "opacity-0"
                            )}
                            style={{ width: `calc((100% - 0.5rem) / ${tabs.length})`, transform: `translateX(${Math.max(activeIndex, 0) * 100}%)` }}
                        />
                        {tabs.map(({ label, icon: Icon, href }, index) => {
                            const active = index === activeIndex;
                            const className = cn(TAB, active ? "font-semibold text-foreground" : "font-medium text-foreground/75");
                            const content = (
                                <>
                                    <Icon size={20} strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
                                    {label}
                                </>
                            );
                            return (
                                <li key={label} className="relative flex-1">
                                    {href ? (
                                        <Link href={href} aria-current={active ? "page" : undefined} className={className} onClick={(event) => scrollToTopIfCurrent(event, href, pathname)}>
                                            {content}
                                        </Link>
                                    ) : (
                                        <button
                                            type="button"
                                            className={className}
                                            onClick={() => (currentUser ? setAccountOpen(true) : onOpen("login"))}
                                        >
                                            {content}
                                        </button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </LiquidGlass>
            </nav>
            {currentUser && <AccountSheet open={accountOpen} onOpenChange={setAccountOpen} currentUser={currentUser} />}
        </>
    );
}
