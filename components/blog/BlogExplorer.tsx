"use client";

import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { useMemo, useState } from "react";

import BlogItem from "@/components/blog/BlogItem";
import ColorHero, { RotatingWord } from "@/components/brand/ColorHero";
import Container from "@/components/layout/Container";
import SearchInput from "@/components/ui/SearchInput";
import { toSentenceCase } from "@/lib/strings";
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
                <div className="w-full max-w-lg">
                    <SearchInput
                        id="blog-search"
                        aria-label="Search articles"
                        size="lg"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onClear={() => setQuery("")}
                        placeholder="Search articles, e.g. GST, podcast, green screen"
                        className="rounded-full"
                    />
                </div>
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
                                        {c.name ? toSentenceCase(c.name) : "All"}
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
                                <BlogItem post={featured} featured priority headingAs="h2" />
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
                                            <BlogItem key={post.id} post={post} headingAs="h2" />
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
