"use client";

import { motion, useScroll, useSpring } from "framer-motion";
import { type ReactNode, useRef } from "react";
import { FiMail } from "react-icons/fi";

import ColorHero from "@/components/brand/ColorHero";
import { useSectionSpy } from "@/components/brand/useSectionSpy";
import Container from "@/components/layout/Container";
import { DetailLabel } from "@/components/ui/DetailList";
import { cn } from "@/lib/utils";

type Props = {
    eyebrow: string;
    title: string;
    summary: string;
    /** Date chips shown in the hero, e.g. "Last updated 21 April 2026". */
    dates: string[];
    children: ReactNode;
};

/**
 * Long-form legal page: colour hero, reading progress, and a contents list built from the
 * `LegalSection` headings in the body that highlights the section being read.
 */
export default function LegalLayout({ eyebrow, title, summary, dates, children }: Props) {
    const bodyRef = useRef<HTMLDivElement>(null);
    const { scrollYProgress } = useScroll({ target: bodyRef, offset: ["start start", "end end"] });
    const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 24, mass: 0.3 });

    const { sections, activeId } = useSectionSpy(bodyRef, "[data-toc]");

    return (
        <main className="bg-background">
            <motion.div
                aria-hidden="true"
                className="fixed inset-x-0 top-0 z-70 h-0.5 origin-left bg-foreground"
                style={{ scaleX: progress }}
            />

            <ColorHero eyebrow={eyebrow} title={title} subtitle={summary}>
                <ul className="flex flex-wrap gap-2 text-xs">
                    {dates.map((date) => (
                        <li key={date} className="rounded-full bg-white/10 px-3 py-1.5 font-medium text-white/80">
                            {date}
                        </li>
                    ))}
                </ul>
            </ColorHero>

            {/* Phone contents strip. */}
            {sections.length > 0 && (
                <nav aria-label="Contents" className="sticky top-16 z-30 border-b border-border bg-background/90 backdrop-blur lg:hidden">
                    <ul className="hide-scrollbar flex gap-2 overflow-x-auto px-4 py-2.5">
                        {sections.map((section, i) => (
                            <li key={section.id}>
                                <a
                                    id={`toc-chip-${section.id}`}
                                    href={`#${section.id}`}
                                    className={cn(
                                        "block whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition",
                                        activeId === section.id ? "bg-foreground text-background" : "bg-muted text-muted-foreground"
                                    )}
                                >
                                    {i + 1}. {section.label}
                                </a>
                            </li>
                        ))}
                    </ul>
                </nav>
            )}

            <Container>
                <div className="grid gap-12 py-12 lg:grid-cols-[16rem_1fr] lg:py-16">
                    <aside className="hidden lg:block">
                        <nav aria-label="Contents" className="sticky top-28 max-h-[calc(100vh-8rem)] overflow-y-auto pr-2">
                            <DetailLabel className="mb-3">Contents</DetailLabel>
                            <ul className="flex flex-col gap-0.5 border-l border-border">
                                {sections.map((section, i) => {
                                    const active = activeId === section.id;
                                    return (
                                        <li key={section.id}>
                                            <a
                                                href={`#${section.id}`}
                                                className={cn(
                                                    "relative -ml-px flex items-center gap-2 border-l-2 py-1.5 pl-4 text-sm transition",
                                                    active
                                                        ? "border-current font-semibold text-foreground"
                                                        : "border-transparent text-muted-foreground hover:text-foreground"
                                                )}
                                            >
                                                <span className={cn("text-xs tabular-nums", active ? "text-foreground" : "text-muted-foreground")}>
                                                    {String(i + 1).padStart(2, "0")}
                                                </span>
                                                <span className="truncate">{section.label}</span>
                                            </a>
                                        </li>
                                    );
                                })}
                            </ul>
                            <a
                                href="mailto:info@contcave.com"
                                className="mt-6 flex items-center gap-2 rounded-2xl bg-muted p-4 text-sm font-medium text-foreground transition hover:bg-neutral-200"
                            >
                                <FiMail aria-hidden="true" /> Questions? info@contcave.com
                            </a>
                        </nav>
                    </aside>

                    <div ref={bodyRef} className="legal-body mx-auto flex w-full max-w-3xl flex-col gap-4">
                        {children}
                    </div>
                </div>
            </Container>
        </main>
    );
}

/** A numbered section heading that also feeds the contents list. */
export function LegalSection({ number, title }: { number: number; title: string }) {
    return (
        <h2
            id={`section-${number}`}
            data-toc={title}
            className="flex scroll-mt-32 items-baseline gap-3 pt-8 text-xl font-bold text-foreground lg:scroll-mt-24"
        >
            <span className="w-7 shrink-0 text-sm font-semibold tabular-nums text-muted-foreground">
                {String(number).padStart(2, "0")}
            </span>
            {title}
        </h2>
    );
}

export function LegalClause({ id, children }: { id?: string; children: ReactNode }) {
    return (
        <p className="text-sm leading-relaxed text-muted-foreground">
            {id && <span className="font-medium text-foreground">{id}</span>} {children}
        </p>
    );
}
