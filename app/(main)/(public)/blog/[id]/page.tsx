import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FiArrowRight } from "react-icons/fi";

import ArticleShell from "@/components/blog/ArticleShell";
import BlogItem from "@/components/blog/BlogItem";
import { GradientBand } from "@/components/brand/ColorHero";
import Container from "@/components/layout/Container";
import JsonLd from "@/components/seo/JsonLd";
import { getBlogGradient } from "@/lib/blogGradient";
import { getStudiosForPost } from "@/lib/blogStudios";
import { getPostData, getSortedPostsData, toBlogCard } from "@/lib/posts";
import { truncateText } from "@/lib/richText";
import {
  absoluteUrl,
  BRAND_NAME,
  breadcrumbJsonLd,
  META_DESCRIPTION_LENGTH,
  OG_IMAGE,
  ORGANIZATION_ID,
  SITE_URL,
  toPlainText,
  WEBSITE_ID,
} from "@/lib/seo";
import { formatISTDate } from "@/lib/utils";
import type { BlogPost } from "@/types/blog";

const FALLBACK_DESCRIPTION =
  "Insights and stories from ContCave on studios, production workflows, and the creative economy in India.";

export const revalidate = 3600;


type RouteParams = { id: string };

const TEAM_BYLINE = /editorial|team|contcave/i;

const ORGANIZATION_AUTHOR = { "@type": "Organization", name: BRAND_NAME, "@id": ORGANIZATION_ID };

const authorsJsonLd = (post: BlogPost) => {
  const names = post.authors ?? [];
  if (!names.length || names.every((name) => TEAM_BYLINE.test(name))) return [ORGANIZATION_AUTHOR];
  return names.map((name) => (TEAM_BYLINE.test(name) ? ORGANIZATION_AUTHOR : { "@type": "Person", name }));
};

const INLINE_LINK = /\[([^\]]+)\]\(((?:\/|https?:\/\/)[^\s)]+)\)/g;
const LINK_CLASS = "font-medium text-foreground underline decoration-foreground/30 underline-offset-4 transition hover:decoration-foreground";

// Renders `[text](url)` inside block content as links; internal paths stay client-side.
const renderInline = (content?: string) => {
  if (!content) return content;
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of content.matchAll(INLINE_LINK)) {
    const [raw, text, href] = match;
    if (match.index > last) parts.push(content.slice(last, match.index));
    parts.push(
      href.startsWith("/") ? (
        <Link key={match.index} href={href} className={LINK_CLASS}>{text}</Link>
      ) : (
        <a key={match.index} href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>{text}</a>
      )
    );
    last = match.index + raw.length;
  }
  if (last === 0) return content;
  if (last < content.length) parts.push(content.slice(last));
  return parts;
};

const describePost = (post: BlogPost) =>
  truncateText(
    toPlainText(post.meta?.description) ??
    toPlainText(post.layout?.find((block) => block.blockType === "paragraph")?.content) ??
    FALLBACK_DESCRIPTION,
    META_DESCRIPTION_LENGTH
  );

export async function generateStaticParams() {
  return getSortedPostsData().map((post) => ({ id: post.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<RouteParams>;
}): Promise<Metadata> {
  try {
    const { id } = await params;
    const post = getPostData(id);
    const description = describePost(post);

    const image = absoluteUrl(post.meta?.image?.url ?? OG_IMAGE);
    const published = post.publishedAt ? new Date(post.publishedAt).toISOString() : undefined;
    const updated = post.updatedAt ? new Date(post.updatedAt).toISOString() : published;
    const canonical = `/blog/${id}`;
    const title = post.title;

    return {
      title,
      description,
      keywords: post.tags?.length ? post.tags : undefined,
      alternates: { canonical },
      openGraph: {
        type: "article",
        title,
        description,
        url: `${SITE_URL}${canonical}`,
        siteName: BRAND_NAME,
        images: [
          {
            url: image,
            width: 1200,
            height: 630,
            alt: post.title,
          },
        ],
        publishedTime: published,
        modifiedTime: updated,
        locale: "en_IN",
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        site: "@ContCave",
        creator: "@ContCave",
        images: [image],
      },
      robots: {
        index: true,
        follow: true,
        googleBot: {
          index: true,
          follow: true,
          "max-image-preview": "large",
          "max-snippet": -1,
        },
      },
    };
  } catch (_error) {
    return {
      title: "Blog",
      description: FALLBACK_DESCRIPTION,
    };
  }
}

export default async function PostPage(props: { params: Promise<RouteParams> }) {
  const { id } = await props.params;
  let post: BlogPost;
  try {
    post = getPostData(id);
  } catch {
    notFound();
  }
  const description = describePost(post);
  const { studios, city } = await getStudiosForPost(post);
  const postUrl = absoluteUrl(`/blog/${id}`);

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "@id": `${SITE_URL}/blog/${id}#article`,
    headline: post.title,
    description,
    image: [absoluteUrl(post.meta?.image?.url ?? OG_IMAGE)],
    author: authorsJsonLd(post),
    publisher: { "@id": ORGANIZATION_ID },
    datePublished: post.publishedAt,
    dateModified: post.updatedAt ?? post.publishedAt,
    keywords: post.tags?.length ? post.tags.join(", ") : undefined,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": postUrl,
    },
    isPartOf: { "@id": WEBSITE_ID },
  };

  const breadcrumbs = breadcrumbJsonLd(
    [{ name: "Home", href: "/" }, { name: "Blog", href: "/blog" }, { name: post.title }],
    postUrl
  );

  const formattedDate = formatISTDate(post.publishedAt);
  const words = post.layout
    .map((block) => [block.content, ...(block.items ?? [])].filter(Boolean).join(" "))
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;
  const readMinutes = Math.max(1, Math.round(words / 220));
  const category = post.categories?.[0]?.title;
  const related = getSortedPostsData()
    .filter((other) => other.id !== post.id)
    .map((other) => ({ other, shared: other.categories.filter((c) => post.categories.some((own) => own.title === c.title)).length }))
    .sort((a, b) => b.shared - a.shared)
    .slice(0, 3)
    .map(({ other }) => toBlogCard(other));

  return (
    <main className="bg-background min-h-screen">
      <JsonLd id={`blog-article-${id}`} data={[articleJsonLd, breadcrumbs]} />

      <ArticleShell
        title={post.title}
        category={category}
        authors={post.authors ?? []}
        date={formattedDate}
        readMinutes={readMinutes}
        cover={post.meta?.image?.url}
        gradient={getBlogGradient(post.id)}
        shareUrl={postUrl}
      >
        <article className="flex flex-col gap-6 text-[1.05rem] leading-relaxed">
          {post.layout.map((block) => {
            switch (block.blockType) {
              case "heading": {
                return (
                  <h2
                    key={block.id}
                    id={`h-${block.id}`}
                    data-toc={block.content}
                    className="mt-6 scroll-mt-32 text-[clamp(1.35rem,2.4vw,1.7rem)] font-bold leading-snug tracking-tight text-foreground lg:scroll-mt-28"
                  >
                    {block.content}
                  </h2>
                );
              }
              case "paragraph":
                return (
                  <p key={block.id} className="text-foreground/80">
                    {renderInline(block.content)}
                  </p>
                );
              case "quote":
                return (
                  <blockquote
                    key={block.id}
                    className="border-l-2 border-foreground py-1 pl-6 text-xl font-medium leading-snug text-foreground"
                  >
                    {renderInline(block.content)}
                  </blockquote>
                );
              case "image":
                return (
                  <figure key={block.id} className="flex flex-col gap-2">
                    <div className="group relative aspect-video w-full overflow-hidden rounded-2xl ring-1 ring-border">
                      <Image
                        src={block.src!}
                        alt={block.alt || ""}
                        fill
                        sizes="(max-width: 768px) 100vw, 768px"
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    </div>
                    {block.alt ? <figcaption className="text-center text-xs text-muted-foreground">{block.alt}</figcaption> : null}
                  </figure>
                );
              case "list":
                return (
                  <ul key={block.id} className="flex flex-col gap-2.5">
                    {block.items?.map((item, i) => (
                      <li key={i} className="flex gap-3 text-foreground/80">
                        <span aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 rounded-full bg-foreground" />
                        <span>{renderInline(item)}</span>
                      </li>
                    ))}
                  </ul>
                );
              default:
                return null;
            }
          })}

          {post.tags?.length ? (
            <div className="mt-6 border-t border-border pt-8">
              <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-muted-foreground">Related topics</p>
              <div className="flex flex-wrap gap-2">
                {post.tags.map((tag) => (
                  <span key={tag} className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </article>
      </ArticleShell>

      <Container>
        <div className="flex flex-col gap-16 pb-20">
          {studios.length ? (
            <section aria-labelledby="blog-studios-heading" className="flex flex-col gap-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Book a space</p>
                  <h2 id="blog-studios-heading" className="text-[clamp(1.6rem,3vw,2.2rem)] font-bold tracking-tight">
                    Studios for this shoot
                  </h2>
                </div>
                {city ? (
                  <Link
                    href={city.href}
                    className="group flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-sm font-semibold text-foreground transition hover:bg-muted"
                  >
                    All studios in {city.name}
                    <FiArrowRight aria-hidden="true" className="transition group-hover:translate-x-1" />
                  </Link>
                ) : null}
              </div>
              <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {studios.map((studio) => (
                  <li key={studio.id}>
                    <Link
                      href={studio.href}
                      className="group block h-full overflow-hidden rounded-3xl bg-background ring-1 ring-border transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:ring-transparent"
                    >
                      {studio.image ? (
                        <div className="relative aspect-4/3 w-full overflow-hidden">
                          <Image
                            src={studio.image}
                            alt={studio.title}
                            fill
                            sizes="(min-width: 1024px) 320px, (min-width: 640px) 50vw, 100vw"
                            className="object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                        </div>
                      ) : null}
                      <div className="flex flex-col gap-1 p-5">
                        <p className="line-clamp-2 font-semibold text-foreground">{studio.title}</p>
                        <p className="text-sm text-muted-foreground">
                          {[studio.kind, studio.city].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {related.length ? (
            <section aria-labelledby="blog-related-heading" className="flex flex-col gap-6">
              <div className="flex flex-col gap-2">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Keep reading</p>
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
