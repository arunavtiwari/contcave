"use client";

import { type RefObject, useEffect, useState } from "react";

export type SpySection = { id: string; label: string };

/**
 * Collects the headings matching `selector` inside `containerRef` (label from `data-toc`, else
 * text) and tracks which one is being read, for a contents list that follows the reader.
 */
export function useSectionSpy(containerRef: RefObject<HTMLElement | null>, selector = "[data-toc]") {
    const [sections, setSections] = useState<SpySection[]>([]);
    const [activeId, setActiveId] = useState<string | null>(null);

    useEffect(() => {
        const headings = Array.from(containerRef.current?.querySelectorAll<HTMLElement>(selector) ?? []).filter((h) => h.id);
        setSections(headings.map((h) => ({ id: h.id, label: h.dataset.toc ?? h.textContent?.trim() ?? "" })));

        const observer = new IntersectionObserver(
            (entries) => {
                const visible = entries
                    .filter((e) => e.isIntersecting)
                    .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
                if (visible[0]) setActiveId(visible[0].target.id);
            },
            { rootMargin: "-20% 0px -70% 0px" }
        );
        headings.forEach((h) => observer.observe(h));
        return () => observer.disconnect();
    }, [containerRef, selector]);

    // Keep the active chip visible in a horizontal phone contents strip.
    useEffect(() => {
        if (!activeId) return;
        document.getElementById(`toc-chip-${activeId}`)?.scrollIntoView({ block: "nearest", inline: "center" });
    }, [activeId]);

    return { sections, activeId };
}
