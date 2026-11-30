"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";

import Button from "@/components/ui/Button";
import { cn } from "@/lib/utils";

const PAGE_FRACTION = 0.8;

type ScrollRowProps = {
  title: ReactNode;
  label: string;
  children: ReactNode;
  listClassName?: string;
};

/**
 * A titled row of cards that scrolls sideways: snap swiping on touch, and previous/next buttons for
 * mouse users, which disable at either end and hide when everything already fits.
 */
export default function ScrollRow({ title, label, children, listClassName }: ScrollRowProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const start = list.scrollLeft <= 1;
    const end = list.scrollLeft + list.clientWidth >= list.scrollWidth - 1;
    setEdges((current) => (current.start === start && current.end === end ? current : { start, end }));
  }, []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [measure]);

  const page = (direction: 1 | -1) => {
    const list = listRef.current;
    list?.scrollBy({ left: direction * list.clientWidth * PAGE_FRACTION, behavior: "smooth" });
  };

  return (
    <section className="space-y-2" aria-label={label}>
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h4 className="text-sm font-medium text-foreground">{title}</h4>
        {!(edges.start && edges.end) && (
          <div className="hidden gap-1.5 pointer-fine:flex">
            <Button outline rounded size="sm" icon={LuChevronLeft} aria-label="Previous" disabled={edges.start} onClick={() => page(-1)} />
            <Button outline rounded size="sm" icon={LuChevronRight} aria-label="Next" disabled={edges.end} onClick={() => page(1)} />
          </div>
        )}
      </div>
      <ul
        ref={listRef}
        onScroll={measure}
        className={cn("flex snap-x snap-mandatory gap-3 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", listClassName)}
      >
        {children}
      </ul>
    </section>
  );
}
