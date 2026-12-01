"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";

import Button from "@/components/ui/Button";
import useUIStore from "@/hooks/useUIStore";
import type { UserRole } from "@/types/user";

type Props = {
    role?: UserRole | null;
    label?: string;
    size?: "sm" | "md" | "lg";
};

/**
 * Starts listing a space: hosts and admins get the listing form, customers go to their profile
 * to switch on hosting, and visitors are asked to log in first.
 */
export default function ListSpaceButton({ role, label = "List your space", size = "lg" }: Props) {
    const router = useRouter();
    const uiStore = useUIStore();

    const handleClick = useCallback(() => {
        if (!role) uiStore.onOpen("login");
        else if (role === "ADMIN" || role === "OWNER") uiStore.onOpen("rent");
        else router.push("/dashboard/profile");
    }, [role, router, uiStore]);

    return <Button label={label} onClick={handleClick} size={size} rounded fit />;
}
