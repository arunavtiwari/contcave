"use client";

import { useEffect, useState } from "react";

const EDGE_PX = 80;
const DELTA_PX = 8;

export default function useHideOnScroll(resetKey: string, enabled = true) {
    const [hidden, setHidden] = useState(false);

    useEffect(() => {
        setHidden(false);
        if (!enabled) return;

        let lastY = window.scrollY;
        let frame = 0;
        const update = () => {
            frame = 0;
            const y = window.scrollY;
            const nearTop = y < EDGE_PX;
            const nearBottom = window.innerHeight + y >= document.documentElement.scrollHeight - EDGE_PX;
            if (nearTop || nearBottom) {
                setHidden(false);
                lastY = y;
                return;
            }
            const delta = y - lastY;
            if (Math.abs(delta) < DELTA_PX) return;
            setHidden(delta > 0);
            lastY = y;
        };
        const onScroll = () => {
            if (!frame) frame = requestAnimationFrame(update);
        };

        window.addEventListener("scroll", onScroll, { passive: true });
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("scroll", onScroll);
        };
    }, [resetKey, enabled]);

    return hidden;
}
