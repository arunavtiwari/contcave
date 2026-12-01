"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Image from "next/image";
import { type ReactNode, useEffect, useState } from "react";

import Container from "@/components/layout/Container";
import { cn } from "@/lib/utils";

export { toneAt,TONES } from "@/lib/brandTones";

/** Cycles through `length` items every `ms`, unless paused (e.g. reduced motion or user control). */
export function useCycle(length: number, ms: number, paused = false) {
    const [index, setIndex] = useState(0);
    useEffect(() => {
        if (paused || length < 2) return;
        const id = window.setInterval(() => setIndex((i) => (i + 1) % length), ms);
        return () => window.clearInterval(id);
    }, [length, ms, paused]);
    return [index, setIndex] as const;
}

/** A quiet dot grid with one soft light that drifts slowly, for dark hero sections. */
export function ColorBackdrop() {
    const reduceMotion = useReducedMotion();
    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <motion.div
                className="absolute -top-40 left-1/4 size-[36rem] rounded-full bg-white/6 blur-3xl"
                animate={reduceMotion ? undefined : { x: [0, 80, 0] }}
                transition={{ duration: 24, repeat: Infinity, ease: "easeInOut" }}
            />
            <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(255,255,255,0.07)_1px,transparent_1px)] bg-size-[24px_24px] mask-[linear-gradient(to_bottom,black,transparent)]" />
        </div>
    );
}

/** Small pill with a pulsing dot, used as the eyebrow above hero headings. */
export function LiveBadge({ children, className }: { children: ReactNode; className?: string }) {
    return (
        <span
            className={cn(
                "flex w-fit items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold uppercase tracking-widest text-white/80",
                className
            )}
        >
            <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
            </span>
            {children}
        </span>
    );
}

/** A word that swaps in place on a loop. */
export function RotatingWord({ words, ms = 2200 }: { words: string[]; ms?: number }) {
    const reduceMotion = useReducedMotion();
    const [index] = useCycle(words.length, ms, Boolean(reduceMotion));
    return (
        <span className="relative inline-grid align-bottom">
            <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                    key={words[index]}
                    initial={{ y: "100%", opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: "-100%", opacity: 0 }}
                    transition={{ duration: 0.45, ease: "easeOut" }}
                    className="text-white underline decoration-emerald-400 decoration-2 underline-offset-[0.18em]"
                >
                    {words[index]}
                </motion.span>
            </AnimatePresence>
        </span>
    );
}

type ColorHeroProps = {
    eyebrow: ReactNode;
    title: ReactNode;
    subtitle?: ReactNode;
    children?: ReactNode;
    /** Content beside the heading on large screens. */
    aside?: ReactNode;
    center?: boolean;
    /** Photo behind the hero, darkened so the text stays readable. */
    image?: string;
};

/** Dark, colourful page hero shared by the marketing and info pages. */
export default function ColorHero({ eyebrow, title, subtitle, children, aside, center, image }: ColorHeroProps) {
    return (
        <section className="relative overflow-hidden bg-neutral-950 text-white">
            {image ? (
                <>
                    <Image src={image} alt="" fill priority sizes="100vw" className="object-cover opacity-40" />
                    <div aria-hidden="true" className="absolute inset-0 bg-linear-to-b from-neutral-950/40 via-neutral-950/70 to-neutral-950" />
                </>
            ) : (
                <ColorBackdrop />
            )}
            <Container>
                <div
                    className={cn(
                        "relative grid gap-12 py-16 md:py-24",
                        aside && "lg:grid-cols-[1.2fr_1fr] lg:items-center"
                    )}
                >
                    <motion.div
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.6 }}
                        className={cn("flex flex-col gap-6", center && "items-center text-center")}
                    >
                        <LiveBadge>{eyebrow}</LiveBadge>
                        <h1 className="text-balance text-[clamp(2.2rem,5.5vw,3.8rem)] font-semibold leading-[1.05] tracking-tight">
                            {title}
                        </h1>
                        {subtitle && <p className="max-w-2xl text-base text-white/70 md:text-lg">{subtitle}</p>}
                        {children}
                    </motion.div>
                    {aside}
                </div>
            </Container>
        </section>
    );
}

/** Dark call-to-action band that closes a page. */
export function GradientBand({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
    return (
        <div className="relative overflow-hidden rounded-3xl bg-neutral-950 px-6 py-12 text-center text-white md:py-16">
            <div
                aria-hidden="true"
                className="absolute inset-0 bg-[radial-gradient(circle,rgba(255,255,255,0.07)_1px,transparent_1px)] bg-size-[22px_22px]"
            />
            <div className="relative flex flex-col items-center gap-5">
                <h2 className="text-balance text-[clamp(1.8rem,3.5vw,2.6rem)] font-bold tracking-tight">{title}</h2>
                {subtitle && <p className="max-w-xl text-white/80">{subtitle}</p>}
                {children}
            </div>
        </div>
    );
}
