"use client";

import { useEffect } from "react";

const TOP_VAR = "--vv-top";
const BOTTOM_VAR = "--vv-bottom";

let subscribers = 0;
let frame = 0;

const update = () => {
    frame = 0;
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement.style;
    root.setProperty(TOP_VAR, `${Math.max(0, viewport.offsetTop)}px`);
    root.setProperty(BOTTOM_VAR, `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`);
};

const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
};

export default function useKeyboardInset(active: boolean) {
    useEffect(() => {
        const viewport = window.visualViewport;
        if (!active || !viewport) return;

        if (subscribers++ === 0) {
            update();
            viewport.addEventListener("resize", schedule);
            viewport.addEventListener("scroll", schedule);
        }
        return () => {
            if (--subscribers > 0) return;
            cancelAnimationFrame(frame);
            frame = 0;
            viewport.removeEventListener("resize", schedule);
            viewport.removeEventListener("scroll", schedule);
            document.documentElement.style.removeProperty(TOP_VAR);
            document.documentElement.style.removeProperty(BOTTOM_VAR);
        };
    }, [active]);
}
