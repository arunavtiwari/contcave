"use client";

import { motion, useScroll, useSpring } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { FaLinkedinIn, FaWhatsapp, FaXTwitter } from "react-icons/fa6";
import { FiArrowLeft, FiCheck, FiClock, FiLink } from "react-icons/fi";

import { ColorBackdrop } from "@/components/brand/ColorHero";
import { useSectionSpy } from "@/components/brand/useSectionSpy";
import Container from "@/components/layout/Container";
import { cn } from "@/lib/utils";

type Props = {
    title: string;
    category?: string;
    authors: string[];
    date: string;
    readMinutes: number;
    cover?: string;
    /** CSS gradient shown when the post has no cover image. */
    gradient: string;
    shareUrl: string;
    children: ReactNode;
};

/** "Samiksha | ContCave Studio Relations" → name "Samiksha", role "ContCave Studio Relations". */
function splitByline(byline: string) {
    const [name, role] = byline.split("|").map((part) => part.trim());
    return { name, role };
}

function ShareButtons({ title, url, vertical }: { title: string; url: string; vertical?: boolean }) {
    const [copied, setCopied] = useState(false);
    const copy = useCallback(async () => {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        } catch {
            /* Clipboard blocked: the other share options still work. */
        }
    }, [url]);

    const text = encodeURIComponent(title);
    const link = encodeURIComponent(url);
    const items = [
        { label: "Share on WhatsApp", href: `https://wa.me/?text=${text}%20${link}`, icon: FaWhatsapp },
        { label: "Share on LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${link}`, icon: FaLinkedinIn },
        { label: "Share on X", href: `https://x.com/intent/post?text=${text}&url=${link}`, icon: FaXTwitter },
    ];
    const base = "flex size-10 items-center justify-center rounded-full bg-muted text-foreground transition hover:-translate-y-0.5 hover:bg-foreground hover:text-background";

    return (
        <div className={cn("flex gap-2", vertical && "flex-col")}>
            {items.map((item) => (
                <a key={item.label} href={item.href} target="_blank" rel="noopener noreferrer" aria-label={item.label} className={base}>
                    <item.icon size={15} aria-hidden="true" />
                </a>
            ))}
            <button type="button" onClick={copy} aria-label={copied ? "Link copied" : "Copy link"} className={cn(base, copied && "bg-foreground text-background")}>
                {copied ? <FiCheck size={15} aria-hidden="true" /> : <FiLink size={15} aria-hidden="true" />}
            </button>
        </div>
    );
}

/** Blog post frame: colour hero with cover, reading progress, live contents and share buttons. */
export default function ArticleShell({ title, category, authors, date, readMinutes, cover, gradient, shareUrl, children }: Props) {
    const bodyRef = useRef<HTMLDivElement>(null);
    const { sections, activeId } = useSectionSpy(bodyRef, "[data-toc]");
    const { scrollYProgress } = useScroll({ target: bodyRef, offset: ["start start", "end end"] });
    const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 24, mass: 0.3 });
    const bylines = authors.map(splitByline);

    return (
        <>
            <motion.div
                aria-hidden="true"
                className="fixed inset-x-0 top-0 z-70 h-0.5 origin-left bg-foreground"
                style={{ scaleX: progress }}
            />

            <section className="relative overflow-hidden bg-neutral-950 pb-28 text-white md:pb-40">
                <ColorBackdrop />
                <Container>
                    <motion.div
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.6 }}
                        className="relative mx-auto flex max-w-3xl flex-col items-center gap-6 pt-12 text-center md:pt-20"
                    >
                        <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                            <Link
                                href="/blog"
                                className="group flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 font-medium text-white/80 transition hover:bg-white/20 hover:text-white"
                            >
                                <FiArrowLeft aria-hidden="true" className="transition group-hover:-translate-x-0.5" /> Blog
                            </Link>
                            {category && (
                                <span className="rounded-full border border-white/20 px-3 py-1.5 font-medium text-white/90">{category}</span>
                            )}
                        </div>
                        <h1 className="text-balance text-[clamp(2rem,4.8vw,3.4rem)] font-semibold leading-[1.08] tracking-tight">{title}</h1>
                        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3 text-sm text-white/70">
                            {bylines.length > 0 && (
                                <span className="flex items-center gap-2.5">
                                    <span className="flex -space-x-2">
                                        {bylines.map((b) => (
                                            <span
                                                key={b.name}
                                                aria-hidden="true"
                                                className="flex size-8 items-center justify-center rounded-full bg-white text-xs font-bold text-neutral-950 ring-2 ring-neutral-950"
                                            >
                                                {b.name.charAt(0).toUpperCase()}
                                            </span>
                                        ))}
                                    </span>
                                    <span className="text-left leading-tight">
                                        <span className="block font-semibold text-white">{bylines.map((b) => b.name).join(", ")}</span>
                                        {bylines[0]?.role && <span className="block text-xs">{bylines[0].role}</span>}
                                    </span>
                                </span>
                            )}
                            <span>{date}</span>
                            <span className="flex items-center gap-1.5">
                                <FiClock aria-hidden="true" /> {readMinutes} min read
                            </span>
                        </div>
                    </motion.div>
                </Container>
            </section>

            <Container>
                <motion.div
                    initial={{ opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.7, delay: 0.15 }}
                    className="relative z-10 mx-auto -mt-20 aspect-video max-w-5xl overflow-hidden rounded-3xl shadow-2xl ring-1 ring-black/5 md:-mt-32"
                >
                    {cover ? (
                        <Image src={cover} alt={title} fill priority sizes="(max-width: 1024px) 100vw, 1024px" className="object-cover" />
                    ) : (
                        <div className="absolute inset-0" style={{ backgroundImage: gradient }} />
                    )}
                </motion.div>
            </Container>

            {sections.length > 1 && (
                <nav aria-label="In this article" className="sticky top-16 z-30 mt-8 border-y border-border bg-background/90 backdrop-blur lg:hidden">
                    <ul className="hide-scrollbar flex gap-2 overflow-x-auto px-4 py-2.5">
                        {sections.map((section) => (
                            <li key={section.id}>
                                <a
                                    id={`toc-chip-${section.id}`}
                                    href={`#${section.id}`}
                                    className={cn(
                                        "block max-w-60 truncate whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition",
                                        activeId === section.id ? "bg-foreground text-background" : "bg-muted text-muted-foreground"
                                    )}
                                >
                                    {section.label}
                                </a>
                            </li>
                        ))}
                    </ul>
                </nav>
            )}

            <Container>
                <div className="grid gap-12 py-12 lg:grid-cols-[15rem_1fr] lg:py-16 xl:grid-cols-[15rem_1fr_15rem]">
                    <aside className="hidden lg:block">
                        <div className="sticky top-28 flex max-h-[calc(100vh-8rem)] flex-col gap-8 overflow-y-auto pr-2">
                            {sections.length > 1 && (
                                <nav aria-label="In this article">
                                    <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">In this article</p>
                                    <ul className="flex flex-col gap-0.5 border-l border-border">
                                        {sections.map((section) => {
                                            const active = activeId === section.id;
                                            return (
                                                <li key={section.id}>
                                                    <a
                                                        href={`#${section.id}`}
                                                        className={cn(
                                                            "-ml-px block border-l-2 py-1.5 pl-4 text-sm leading-snug transition",
                                                            active
                                                                ? "border-foreground font-semibold text-foreground"
                                                                : "border-transparent text-muted-foreground hover:text-foreground"
                                                        )}
                                                    >
                                                        {section.label}
                                                    </a>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </nav>
                            )}
                            <div className="xl:hidden">
                                <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">Share</p>
                                <ShareButtons title={title} url={shareUrl} />
                            </div>
                        </div>
                    </aside>

                    <div ref={bodyRef} className="mx-auto w-full max-w-3xl">
                        {children}
                        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-muted/60 p-5 lg:hidden">
                            <p className="text-sm font-semibold text-foreground">Found this useful? Share it.</p>
                            <ShareButtons title={title} url={shareUrl} />
                        </div>
                    </div>

                    <aside className="hidden xl:block">
                        <div className="sticky top-28 flex flex-col items-start gap-3">
                            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Share</p>
                            <ShareButtons title={title} url={shareUrl} vertical />
                        </div>
                    </aside>
                </div>
            </Container>
        </>
    );
}
