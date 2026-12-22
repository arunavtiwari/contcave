import type { Metadata } from "next";

import { splitByline } from "@/lib/blogByline";
import { inlineText } from "@/lib/blogInline";
import { postModifiedAt, postPath } from "@/lib/posts";
import { truncateText } from "@/lib/richText";
import {
  absoluteUrl,
  BRAND_NAME,
  breadcrumbJsonLd,
  faqJsonLd,
  FOUNDERS,
  META_DESCRIPTION_LENGTH,
  OG_IMAGE,
  ORGANIZATION_ID,
  socialMetadata,
  TITLE_LENGTH,
  TITLE_SUFFIX,
  toPlainText,
  WEBSITE_ID,
} from "@/lib/seo";
import type { BlogPost } from "@/types/blog";
import type { Faq } from "@/types/faq";

const FALLBACK_DESCRIPTION =
  "Insights and stories from ContCave on studios, production workflows, and the creative economy in India.";

const TEAM_BYLINE = /editorial|team|contcave/i;
const FAQ_HEADING = /^(faqs?\b|frequently asked)/i;

const ORGANIZATION_AUTHOR = { "@type": "Organization", name: BRAND_NAME, "@id": ORGANIZATION_ID };

const authorJsonLd = (byline: string) => {
  const { name, role } = splitByline(byline);
  if (TEAM_BYLINE.test(name)) return ORGANIZATION_AUTHOR;
  const founder = FOUNDERS.find((person) => person.name === name);
  return founder ? { "@type": "Person", ...founder } : { "@type": "Person", name, jobTitle: role };
};

export const authorsJsonLd = ({ authors }: Pick<BlogPost, "authors">) =>
  authors?.length ? authors.map(authorJsonLd) : [ORGANIZATION_AUTHOR];

const describePost = (post: BlogPost) =>
  truncateText(
    toPlainText(post.meta?.description) ??
    toPlainText(inlineText(post.layout?.find((block) => block.blockType === "paragraph")?.content)) ??
    FALLBACK_DESCRIPTION,
    META_DESCRIPTION_LENGTH
  );

export function postFaqs({ layout }: Pick<BlogPost, "layout">): Faq[] {
  const start = layout.findIndex((block) => block.blockType === "heading" && FAQ_HEADING.test(block.content ?? ""));
  if (start < 0) return [];

  const faqs: Faq[] = [];
  for (const block of layout.slice(start + 1)) {
    if (block.blockType === "heading") {
      const question = block.content?.trim() ?? "";
      if (!question.endsWith("?")) break;
      faqs.push({ question, answer: "" });
      continue;
    }
    const current = faqs.at(-1);
    if (!current) continue;
    const text = [block.content, ...(block.items ?? [])].map((part) => inlineText(part).trim()).filter(Boolean).join(" ");
    current.answer = [current.answer, text].filter(Boolean).join(" ");
  }
  return faqs.filter((faq) => faq.answer);
}

const metadataTitle = (post: BlogPost): Metadata["title"] => {
  const title = (post.meta?.title || post.title).replace(TITLE_SUFFIX, "");
  return title.length <= TITLE_LENGTH ? title : { absolute: title };
};

export function buildPostMetadata(post: BlogPost): Metadata {
  const { title } = post;
  const description = describePost(post);
  const path = postPath(post.id);
  const cover = post.meta?.image?.url;

  return {
    title: metadataTitle(post),
    description,
    keywords: post.tags?.length ? post.tags : undefined,
    alternates: { canonical: path },
    ...socialMetadata({
      title,
      description,
      path,
      image: cover ? { url: absoluteUrl(cover), alt: title } : undefined,
      article: {
        publishedTime: new Date(post.publishedAt).toISOString(),
        modifiedTime: new Date(postModifiedAt(post)).toISOString(),
      },
    }),
  };
}

export const postSummaryJsonLd = (post: BlogPost) => {
  const url = absoluteUrl(postPath(post.id));
  return {
    "@type": "BlogPosting",
    "@id": `${url}#article`,
    headline: post.title,
    url,
    description: describePost(post),
    image: absoluteUrl(post.meta?.image?.url ?? OG_IMAGE),
    author: authorsJsonLd(post),
    datePublished: post.publishedAt,
    dateModified: postModifiedAt(post),
  };
};

export function buildPostJsonLd(post: BlogPost) {
  const url = absoluteUrl(postPath(post.id));
  const faqs = postFaqs(post);

  return [
    {
      "@context": "https://schema.org",
      ...postSummaryJsonLd(post),
      publisher: { "@id": ORGANIZATION_ID },
      keywords: post.tags?.length ? post.tags.join(", ") : undefined,
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
      isPartOf: { "@id": WEBSITE_ID },
      inLanguage: "en-IN",
    },
    {
      "@context": "https://schema.org",
      ...breadcrumbJsonLd([{ name: "Home", href: "/" }, { name: "Blog", href: "/blog" }, { name: post.title }], url),
    },
    ...(faqs.length ? [faqJsonLd(faqs)] : []),
  ];
}
