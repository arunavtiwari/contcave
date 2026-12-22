"use client";

import { motion } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import React from "react";
import { FiArrowRight } from "react-icons/fi";

import { getBlogGradient } from "@/lib/blogGradient";
import { toSentenceCase } from "@/lib/strings";
import { cn, formatISTDate } from "@/lib/utils";
import { BlogCard } from "@/types/blog";

interface BlogItemProps {
    post: BlogCard;
    featured?: boolean;
    priority?: boolean;
    headingAs?: "h2" | "h3";
}

const BlogItem: React.FC<BlogItemProps> = ({ post, featured, priority, headingAs: Title = "h3" }) => {
    const category = post.categories[0];
    return (
        <motion.div layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} className="h-full">
            <Link
                href={`/blog/${post.id}`}
                className={cn(
                    "group flex h-full overflow-hidden rounded-3xl border border-border bg-background transition duration-300 hover:-translate-y-1 hover:border-foreground/20 focus-visible:border-foreground focus-visible:outline-none",
                    featured ? "flex-col md:flex-row" : "flex-col"
                )}
            >
                <div className={cn("relative overflow-hidden", featured ? "aspect-video md:aspect-auto md:w-3/5" : "aspect-16/10")}>
                    {post.meta.image ? (
                        <Image
                            src={post.meta.image.url}
                            alt={post.title}
                            fill
                            preload={priority}
                            fetchPriority={priority ? "high" : undefined}
                            sizes={featured ? "(max-width: 768px) 100vw, 60vw" : "(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"}
                            className="object-cover transition-transform duration-700 group-hover:scale-105"
                        />
                    ) : (
                        <div
                            className="absolute inset-0 transition-transform duration-700 group-hover:scale-105"
                            style={{ backgroundImage: getBlogGradient(post.id) }}
                        />
                    )}
                    {featured && (
                        <span className="absolute left-4 top-4 rounded-full bg-white px-3 py-1 text-xs font-bold text-neutral-900">
                            Latest
                        </span>
                    )}
                </div>

                <div className={cn("flex flex-1 flex-col gap-3 p-5", featured && "md:justify-center md:p-10")}>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                        {category && (
                            <span className="rounded-full bg-muted px-2.5 py-1 font-semibold text-foreground">
                                {toSentenceCase(category)}
                            </span>
                        )}
                        <span className="text-muted-foreground">
                            {formatISTDate(post.publishedAt, { day: "numeric", month: "short", year: "numeric" })}
                        </span>
                    </div>
                    <Title
                        className={cn(
                            "font-bold leading-snug text-foreground",
                            featured ? "text-[clamp(1.4rem,2.6vw,2rem)] tracking-tight" : "line-clamp-2 text-lg"
                        )}
                    >
                        {post.title}
                    </Title>
                    {post.meta.description && (
                        <p className={cn("text-sm text-muted-foreground", featured ? "line-clamp-3" : "line-clamp-2")}>
                            {post.meta.description}
                        </p>
                    )}
                    <span className="mt-auto flex items-center gap-1.5 pt-1 text-sm font-semibold text-foreground">
                        Read
                        <FiArrowRight aria-hidden="true" className="transition group-hover:translate-x-1" />
                    </span>
                </div>
            </Link>
        </motion.div>
    );
};

export default BlogItem;
