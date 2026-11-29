"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import ConciergeWidget from "@/components/concierge/ConciergeWidget";
import WhatsAppFloatingButton from "@/components/layout/WhatsAppFloatingButton";
import { FLOATING_BUTTON_SIZE } from "@/components/ui/floatingButton";
import ScrollToTop from "@/components/ui/ScrollToTop";
import { FLOATING_OBSTACLE_ATTRIBUTE, type FloatingActionsMode, floatingActionsMode } from "@/lib/layout/floatingActions";
import { cn } from "@/lib/utils";

export default function FloatingActions({ spot }: { spot: boolean }) {
    const stackRef = useRef<HTMLDivElement>(null);
    const renderedMode = useRef<FloatingActionsMode>("full");
    const fullWidth = useRef(FLOATING_BUTTON_SIZE);
    const [mode, setMode] = useState<FloatingActionsMode>("full");

    useLayoutEffect(() => {
        renderedMode.current = mode;
    }, [mode]);

    useEffect(() => {
        const stack = stackRef.current;
        if (!stack) return;

        let frame = 0;
        const measure = () => {
            frame = 0;
            const rect = stack.getBoundingClientRect();
            if (renderedMode.current === "full") fullWidth.current = rect.width;
            const obstacles = [...document.querySelectorAll(`[${FLOATING_OBSTACLE_ATTRIBUTE}]`)].map((element) => element.getBoundingClientRect());
            setMode(floatingActionsMode(rect, { full: fullWidth.current, compact: FLOATING_BUTTON_SIZE }, obstacles));
        };
        const schedule = () => {
            if (!frame) frame = requestAnimationFrame(measure);
        };

        measure();
        const resizeObserver = new ResizeObserver(schedule);
        resizeObserver.observe(stack);
        const mutationObserver = new MutationObserver(schedule);
        mutationObserver.observe(document.body, { childList: true, subtree: true });
        window.addEventListener("scroll", schedule, { passive: true });
        window.addEventListener("resize", schedule);
        return () => {
            cancelAnimationFrame(frame);
            resizeObserver.disconnect();
            mutationObserver.disconnect();
            window.removeEventListener("scroll", schedule);
            window.removeEventListener("resize", schedule);
        };
    }, []);

    return (
        <div
            ref={stackRef}
            className={cn(
                "fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3 transition-[opacity,visibility] duration-200",
                mode === "hidden" && "invisible opacity-0"
            )}
        >
            {spot && <ConciergeWidget compact={mode !== "full"} />}
            <WhatsAppFloatingButton />
            <ScrollToTop />
        </div>
    );
}
