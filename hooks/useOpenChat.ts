"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";

import { MD_BREAKPOINT, useMediaQuery } from "@/hooks/useMediaQuery";

export function useOpenChat() {
    const router = useRouter();
    const isDesktop = useMediaQuery(MD_BREAKPOINT);

    return useCallback((reservationId: string) => {
        const href = `/dashboard/chat/${reservationId}`;
        if (isDesktop) window.open(href, "_blank");
        else router.push(href);
    }, [isDesktop, router]);
}
