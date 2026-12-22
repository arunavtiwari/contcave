import { describe, expect, it } from "vitest";

import { inlineParts, inlineText } from "@/lib/blogInline";
import { authorsJsonLd, buildPostJsonLd, buildPostMetadata, postFaqs } from "@/lib/blogSeo";
import { findPost, getSortedPostsData, postModifiedAt } from "@/lib/posts";
import type { BlogPost } from "@/types/blog";

const post = (overrides: Partial<BlogPost> = {}): BlogPost => ({
    id: "sample",
    title: "Sample post",
    categories: [],
    publishedAt: "2026-01-02T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    createdAt: "2026-01-02T00:00:00Z",
    authors: ["ContCave Editorial"],
    hero: { type: "text", richText: [], links: [] },
    layout: [],
    slug: "sample",
    meta: { title: "Sample post", description: "About samples." },
    _status: "published",
    enablePremiumContent: false,
    populatedAuthors: [],
    premiumContent: [],
    tags: [],
    ...overrides,
});

describe("post authors", () => {
    it("credits the organisation for team bylines and a person for named ones", () => {
        expect(authorsJsonLd(post())).toMatchObject([{ "@type": "Organization" }]);
        expect(authorsJsonLd(post({ authors: ["Samiksha | ContCave Studio Relations"] }))).toEqual([
            { "@type": "Person", name: "Samiksha", jobTitle: "ContCave Studio Relations" },
        ]);
        expect(authorsJsonLd(post({ authors: ["Arunav Tiwari"] }))).toMatchObject([
            { "@type": "Person", sameAs: expect.stringContaining("linkedin.com") },
        ]);
    });
});

describe("postFaqs", () => {
    it("reads the questions under the FAQ heading and stops at the next section", () => {
        const layout: BlogPost["layout"] = [
            { id: "h0", blockType: "heading", content: "Is this counted?" },
            { id: "p0", blockType: "paragraph", content: "No." },
            { id: "h1", blockType: "heading", content: "FAQs: samples" },
            { id: "h2", blockType: "heading", content: "How much?" },
            { id: "p2", blockType: "paragraph", content: "See [all studios](/studios)." },
            { id: "l2", blockType: "list", items: ["One", "Two"] },
            { id: "h3", blockType: "heading", content: "Why book with ContCave" },
            { id: "p3", blockType: "paragraph", content: "Reasons." },
        ];
        expect(postFaqs({ layout })).toEqual([{ question: "How much?", answer: "See all studios. One Two" }]);
        expect(postFaqs({ layout: layout.slice(0, 2) })).toEqual([]);
    });
});

describe("post metadata", () => {
    it("adds the brand only when the title still fits", () => {
        expect(buildPostMetadata(post({ meta: { title: "Short title | ContCave", description: "d" } })).title).toBe("Short title");
        const long = "A search title that is already fifty-five characters long";
        expect(buildPostMetadata(post({ meta: { title: long, description: "d" } })).title).toEqual({ absolute: long });
    });

    it("never reports a modified date before the published one", () => {
        expect(postModifiedAt({ publishedAt: "2025-11-03", updatedAt: "2025-01-27" })).toBe("2025-11-03");
        expect(postModifiedAt({ publishedAt: "2025-11-03", updatedAt: "2025-12-01" })).toBe("2025-12-01");
    });

    it("gives every JSON-LD block its own context", () => {
        for (const block of buildPostJsonLd(post())) expect(block).toHaveProperty("@context", "https://schema.org");
    });
});

describe("inline links", () => {
    it("splits text around links", () => {
        expect(inlineParts("a [b](/c) d")).toEqual([
            { text: "a ", index: 0 },
            { text: "b", href: "/c", index: 2 },
            { text: " d", index: 9 },
        ]);
        expect(inlineText(undefined)).toBe("");
    });
});

describe("published posts", () => {
    const posts = getSortedPostsData();

    it("have matching ids, valid dates and no links to missing posts", () => {
        const ids = new Set(posts.map(({ id }) => id));
        for (const entry of posts) {
            expect(entry.slug).toBe(entry.id);
            expect(postModifiedAt(entry)).toBe(entry.updatedAt);
            const links = entry.layout
                .flatMap((block) => [block.content ?? "", ...(block.items ?? [])])
                .flatMap(inlineParts)
                .flatMap(({ href }) => (href?.startsWith("/blog/") ? [href.slice("/blog/".length)] : []));
            for (const id of links) expect(ids.has(id), `${entry.id} -> ${id}`).toBe(true);
        }
    });

    it("cannot be read from outside the posts folder", () => {
        expect(findPost("../../package")).toBeUndefined();
        expect(findPost(posts[0].id)?.id).toBe(posts[0].id);
    });
});
