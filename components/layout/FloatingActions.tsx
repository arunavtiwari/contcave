"use client";

import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

import WhatsAppFloatingButton from "@/components/layout/WhatsAppFloatingButton";
import SpotWidget from "@/components/spot/SpotWidget";
import { FLOATING_BUTTON_SIZE } from "@/components/ui/floatingButton";
import ScrollToTop from "@/components/ui/ScrollToTop";
import { FLOATING_OBSTACLE_ATTRIBUTE, type FloatingActionsMode, floatingActionsMode } from "@/lib/layout/floatingActions";
import { cn } from "@/lib/utils";

function useFloatingMode(stackRef: RefObject<HTMLDivElement | null>): FloatingActionsMode {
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
    }, [stackRef]);

    return mode;
}

function FloatingStack({ side, children }: { side: "left" | "right"; children: (mode: FloatingActionsMode) => ReactNode }) {
    const stackRef = useRef<HTMLDivElement>(null);
    const mode = useFloatingMode(stackRef);
    return (
        <div
            ref={stackRef}
            className={cn(
                "fixed bottom-[calc(var(--bottom-bar-h)+0.75rem)] z-50 md:bottom-5 flex flex-col gap-3 translate-y-(--bottom-bar-shift) transition-[opacity,visibility,transform] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] md:translate-y-0",
                side === "left" ? "left-5 items-start" : "right-5 items-end",
                mode === "hidden" && "invisible opacity-0"
            )}
        >
            {children(mode)}
        </div>
    );
}

export default function FloatingActions({ spot }: { spot: boolean }) {
    return (
        <>
            <FloatingStack side="left">
                {() => (
                    <>
                        <ScrollToTop className="max-md:hidden" />
                        <WhatsAppFloatingButton />
                    </>
                )}
            </FloatingStack>
            {spot && <FloatingStack side="right">{(mode) => <SpotWidget compact={mode !== "full"} />}</FloatingStack>}
        </>
    );
}
