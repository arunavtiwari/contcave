"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { LuSparkles } from "react-icons/lu";

import Button from "@/components/ui/Button";
import { floatingButton } from "@/components/ui/floatingButton";
import { SPOT_NAME } from "@/lib/spot/types";
import { cn } from "@/lib/utils";

const loadPanel = () => import("./SpotPanel");
const SpotPanel = dynamic(loadPanel, { ssr: false });

const PRELOAD_DELAY_MS = 4_000;

const preloadPanel = () => {
    loadPanel().catch((error: unknown) => console.warn("[spot] preloading the chat failed", error));
};

export default function SpotWidget({ compact = false }: { compact?: boolean }) {
    const [open, setOpen] = useState(false);
    const [requested, setRequested] = useState(false);
    const [ready, setReady] = useState(false);
    const onReady = useCallback(() => setReady(true), []);
    const hidden = open && ready;

    useEffect(() => {
        const timer = setTimeout(preloadPanel, PRELOAD_DELAY_MS);
        return () => clearTimeout(timer);
    }, []);

    return (
        <>
            <Button
                onClick={() => {
                    setRequested(true);
                    setOpen(true);
                }}
                onPointerEnter={preloadPanel}
                onFocus={preloadPanel}
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-hidden={hidden || undefined}
                tabIndex={hidden ? -1 : undefined}
                aria-label={`Plan your shoot with ${SPOT_NAME}, ContCave's AI assistant`}
                fit
                className={cn(
                    floatingButton(),
                    "px-0 text-sm font-medium transition-[opacity,transform] duration-200",
                    !compact && "sm:px-4",
                    hidden && "pointer-events-none scale-90 opacity-0"
                )}
            >
                <LuSparkles aria-hidden="true" className="size-5" />
                <span className={cn("hidden", !compact && "sm:inline")}>Plan my shoot</span>
            </Button>
            {requested && <SpotPanel open={open} onOpenChange={setOpen} onReady={onReady} />}
        </>
    );
}
