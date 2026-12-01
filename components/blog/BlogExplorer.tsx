"use client";

import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { useMemo, useState } from "react";
import { FiSearch, FiX } from "react-icons/fi";

import BlogItem from "@/components/blog/BlogItem";
import ColorHero, { RotatingWord } from "@/components/brand/ColorHero";
import Container from "@/components/layout/Container";
import { cn } from "@/lib/utils";
import type { BlogCard } from "@/types/blog";


export default function BlogExplorer({ posts }: { posts: BlogCard[] }) {
    const [category, setCategory] = useState<string | null>(null);
    const [query, setQuery] = useState("");

    const categories = useMemo(() => {
        const counts = new Map<string, number>();
        posts.forEach((post) => post.categories.forEach((c) => counts.set(c, (counts.get(c) ?? 0) + 1)));
        return Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
    }, [posts]);


    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return posts.filter(
            (post) =>
                (!category || post.categories.includes(category)) &&
                (!q || post.title.toLowerCase().includes(q) || post.meta.description?.toLowerCase().includes(q))
        );
    }, [posts, category, query]);

    const browsing = !category && !query.trim();
    const [featured, ...rest] = filtered;
    const grid = browsing ? rest : filtered;

    return (
        <>
            <ColorHero
                eyebrow="ContCave journal"
                title={
                    <>
                        Ideas for your next <RotatingWord words={["photo shoot", "podcast", "brand film", "reel", "studio day"]} />
                    </>
                }
                subtitle="Guides, costs and checklists for creators, brands and studio owners."
            >
                <label className="relative flex w-full max-w-lg items-center">
                    <span className="sr-only">Search articles</span>
                    <FiSearch aria-hidden="true" className="pointer-events-none absolute left-4 text-neutral-500" />
                    <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search articles, e.g. GST, podcast, green screen"
                        className="h-12 w-full rounded-full bg-white pl-11 pr-11 text-sm text-neutral-900 shadow-lg outline-none ring-2 ring-transparent transition placeholder:text-neutral-400 focus:ring-white/40"
                    />
                    {query && (
                        <button
                            type="button"
                            onClick={() => setQuery("")}
                            aria-label="Clear search"
                            className="absolute right-3 flex size-7 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100"
                        >
                            <FiX />
                        </button>
                    )}
                </label>
            </ColorHero>

            <nav aria-label="Categories" className="sticky top-16 z-30 border-b border-border bg-background/90 backdrop-blur md:top-20">
                <Container>
                    <ul className="hide-scrollbar flex gap-2 overflow-x-auto py-3">
                        {[{ name: null as string | null, count: posts.length }, ...categories].map((c) => {
                            const active = category === c.name;
                            return (
                                <li key={c.name ?? "all"}>
                                    <button
                                        type="button"
                                        onClick={() => setCategory(c.name)}
                                        aria-pressed={active}
                                        className={cn(
                                            "flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition",
                                            active
                                                ? "bg-foreground text-background"
                                                : "bg-muted text-muted-foreground hover:bg-neutral-200 hover:text-foreground"
                                        )}
                                    >
                                        {c.name ?? "All"}
                                        <span className={cn("text-xs tabular-nums", active ? "opacity-80" : "opacity-60")}>{c.count}</span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </Container>
            </nav>

            <section className="py-12 md:py-16">
                <Container>
                    <LayoutGroup>
                        <div className="flex flex-col gap-10">
                            {browsing && featured && (
                                <BlogItem post={featured} featured priority />
                            )}

                            {filtered.length === 0 ? (
                                <div className="flex flex-col items-center gap-3 rounded-3xl bg-muted/50 py-16 text-center">
                                    <p className="font-semibold text-foreground">No articles match that.</p>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setQuery("");
                                            setCategory(null);
                                        }}
                                        className="rounded-full bg-neutral-950 px-4 py-2 text-sm font-semibold text-white"
                                    >
                                        Show all articles
                                    </button>
                                </div>
                            ) : (
                                <motion.div layout className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                                    <AnimatePresence initial={false}>
                                        {grid.map((post) => (
                                            <BlogItem key={post.id} post={post} />
                                        ))}
                                    </AnimatePresence>
                                </motion.div>
                            )}
                        </div>
                    </LayoutGroup>
                </Container>
            </section>
        </>
    );
}
