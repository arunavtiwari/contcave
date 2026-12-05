"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";

let pagesSeen = 0;
let lastPath: string | null = null;

export function useTrackInAppHistory() {
    const pathname = usePathname();
    useEffect(() => {
        if (pathname === lastPath) return;
        lastPath = pathname;
        pagesSeen += 1;
    }, [pathname]);
}

const cameFromSite = () => {
    if (!document.referrer) return false;
    try {
        return new URL(document.referrer).origin === window.location.origin;
    } catch {
        return false;
    }
};

export function useInAppBack(fallback: string) {
    const router = useRouter();
    return useCallback(() => {
        if (pagesSeen > 1 || (cameFromSite() && window.history.length > 1)) router.back();
        else router.push(fallback);
    }, [router, fallback]);
}
