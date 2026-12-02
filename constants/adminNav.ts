import type { IconType } from "react-icons";
import { LuCalendarCheck, LuLayers, LuReceipt, LuScrollText, LuSparkles, LuUserCog, LuUsers } from "react-icons/lu";

import { can, type Permission } from "@/lib/user/permissions";
import type { UserRole } from "@/types/user";

const NAV_ITEMS = [
    {
        name: "Listings",
        href: "/admin/dashboard/listings",
        icon: LuLayers,
        permission: "listings.manage",
    },
    {
        name: "Bookings",
        href: "/admin/dashboard/bookings",
        icon: LuCalendarCheck,
        permission: "bookings.view",
    },
    {
        name: "Finance",
        href: "/admin/dashboard/finance",
        icon: LuReceipt,
        permission: "documents.view",
    },
    {
        name: "Owners",
        href: "/admin/dashboard/owners",
        icon: LuUsers,
        permission: "owners.manage",
    },
    {
        name: "Users",
        href: "/admin/dashboard/users",
        icon: LuUserCog,
        permission: "users.manage",
    },
    {
        name: "Spot",
        href: "/admin/dashboard/spot",
        icon: LuSparkles,
        permission: "spot.manage",
    },
    {
        name: "Job logs",
        href: "/admin/dashboard/logs",
        icon: LuScrollText,
        permission: "logs.view",
    },
] as const satisfies ReadonlyArray<{ name: string; href: string; icon: IconType; permission: Permission }>;

export const navItemsFor = (role: UserRole) => NAV_ITEMS.filter((item) => can(role, item.permission));

export const adminHomeFor = (role: UserRole) => navItemsFor(role)[0]?.href ?? "/";

export function adminEditListingHref(listingId: string) {
    return `/admin/dashboard/listings/${listingId}/edit`;
}
