"use client";

import { signOut } from "next-auth/react";
import { useCallback } from "react";
import type { IconType } from "react-icons";
import { FiCalendar, FiHeart, FiLogIn, FiLogOut, FiPlusCircle, FiUser, FiUserCheck, FiUserPlus } from "react-icons/fi";
import { MdApartment } from "react-icons/md";

import useUIStore from "@/hooks/useUIStore";
import { isOwner } from "@/lib/user/permissions";
import type { SafeUser } from "@/types/user";

type AccountAction = "login" | "register" | "rent" | "signOut";

export type AccountMenuItem = {
    label: string;
    icon: IconType;
    href?: string;
    action?: AccountAction;
    destructive?: boolean;
    group?: boolean;
};

export function accountMenuItems(user: SafeUser | null | undefined): AccountMenuItem[] {
    if (!user) {
        return [
            { label: "Log in", icon: FiLogIn, action: "login" },
            { label: "Sign up", icon: FiUserPlus, action: "register" },
        ];
    }
    return [
        { label: "My bookings", icon: FiCalendar, href: "/dashboard/bookings" },
        { label: "My favorites", icon: FiHeart, href: "/dashboard/favorites" },
        ...(isOwner(user.role)
            ? [
                { label: "Customer reservations", icon: FiUserCheck, href: "/dashboard/reservations" },
                { label: "My properties", icon: MdApartment, href: "/dashboard/properties" },
                { label: "List your space", icon: FiPlusCircle, action: "rent" as const },
            ]
            : []),
        { label: "My profile", icon: FiUser, href: "/dashboard/profile" },
        { label: "Log out", icon: FiLogOut, action: "signOut", destructive: true, group: true },
    ];
}

export function useAccountAction() {
    const onOpen = useUIStore((state) => state.onOpen);
    return useCallback(
        (action: AccountAction) => {
            if (action === "signOut") void signOut({ callbackUrl: "/" });
            else onOpen(action);
        },
        [onOpen]
    );
}
