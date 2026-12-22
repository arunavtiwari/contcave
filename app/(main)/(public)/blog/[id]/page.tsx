import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FiArrowRight } from "react-icons/fi";

import ArticleShell from "@/components/blog/ArticleShell";
import BlogItem from "@/components/blog/BlogItem";
import PostBody from "@/components/blog/PostBody";
import PostStudios from "@/components/blog/PostStudios";
import { GradientBand } from "@/components/brand/ColorHero";
import Container from "@/components/layout/Container";
import JsonLd from "@/components/seo/JsonLd";
import { DetailLabel } from "@/components/ui/DetailList";
import { getBlogGradient } from "@/lib/blogGradient";
import { buildPostJsonLd, buildPostMetadata } from "@/lib/blogSeo";
import { getStudiosForPost } from "@/lib/blogStudios";
import { findPost, getSortedPostsData, postPath, toBlogCard } from "@/lib/posts";
import { absoluteUrl } from "@/lib/seo";
import { formatISTDate } from "@/lib/utils";
import type { BlogPost } from "@/types/blog";

export const revalidate = 3600;

type Props = { params: Promise<{ id: string }> };

const WORDS_PER_MINUTE = 220;
const RELATED_POSTS = 3;

function readMinutesOf({ layout }: BlogPost) {
  const words = layout
    .flatMap((block) => [block.content ?? "", ...(block.items ?? [])])
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

function relatedPosts(post: BlogPost) {
  const own = new Set(post.categories.map((category) => category.title));
  return getSortedPostsData()
    .filter((other) => other.id !== post.id)
    .map((other) => ({ other, shared: other.categories.filter((category) => own.has(category.title)).length }))
    .sort((a, b) => b.shared - a.shared)
    .slice(0, RELATED_POSTS)
    .map(({ other }) => toBlogCard(other));
}

export async function generateStaticParams() {
  return getSortedPostsData().map((post) => ({ id: post.id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = findPost((await params).id);
  return post ? buildPostMetadata(post) : { title: "Blog", robots: { index: false, follow: true } };
}

export default async function PostPage({ params }: Props) {
  const post = findPost((await params).id);
  if (!post) notFound();

  const { studios, city } = await getStudiosForPost(post);
  const related = relatedPosts(post);

  return (
    <main className="bg-background min-h-screen">
      <JsonLd id={`blog-article-${post.id}`} data={buildPostJsonLd(post)} />

      <ArticleShell
        title={post.title}
        category={post.categories?.[0]?.title}
        authors={post.authors ?? []}
        date={formatISTDate(post.publishedAt)}
        readMinutes={readMinutesOf(post)}
        cover={post.meta?.image?.url}
        gradient={getBlogGradient(post.id)}
        shareUrl={absoluteUrl(postPath(post.id))}
      >
        <PostBody layout={post.layout} tags={post.tags} />
      </ArticleShell>

      <Container>
        <div className="flex flex-col gap-16 pb-20">
          {studios.length ? <PostStudios studios={studios} city={city} /> : null}

          {related.length ? (
            <section aria-labelledby="blog-related-heading" className="flex flex-col gap-6">
              <div className="flex flex-col gap-2">
                <DetailLabel>Keep reading</DetailLabel>
                <h2 id="blog-related-heading" className="text-[clamp(1.6rem,3vw,2.2rem)] font-bold tracking-tight">
                  More from the journal
                </h2>
              </div>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {related.map((card) => (
                  <BlogItem key={card.id} post={card} />
                ))}
              </div>
            </section>
          ) : null}

          <GradientBand title="Planning a shoot?" subtitle="Compare verified studios, see live availability and book online.">
            <Link
              href="/studios"
              className="group flex items-center gap-2 rounded-full bg-white px-6 py-3 font-semibold text-neutral-950 transition hover:bg-white/90"
            >
              Find a studio
              <FiArrowRight aria-hidden="true" className="transition group-hover:translate-x-1" />
            </Link>
          </GradientBand>
        </div>
      </Container>
    </main>
  );
}
