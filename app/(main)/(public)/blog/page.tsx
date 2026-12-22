import type { Metadata } from "next";

import BlogExplorer from "@/components/blog/BlogExplorer";
import JsonLd from "@/components/seo/JsonLd";
import { postSummaryJsonLd } from "@/lib/blogSeo";
import { getSortedPostsData, toBlogCard } from "@/lib/posts";
import {
  BRAND_NAME,
  brandSocialImage,
  ORGANIZATION_ID,
  SITE_URL,
  socialMetadata,
} from "@/lib/seo";

export const revalidate = 3600;

const DESCRIPTION =
  "Read ContCave's latest articles on studio booking, production workflows, and creative industry insights across India." as const;

export const metadata: Metadata = {
  title: "Blogs: Insights, Tips, and Updates",
  description: DESCRIPTION,
  keywords: [
    "ContCave blog",
    "studio booking tips",
    "photography studio guide",
    "production workflow",
    "shoot locations India",
    "content creation tips",
    "studio rental guide",
  ],
  alternates: {
    canonical: "/blog",
  },
  ...socialMetadata({ title: "Blogs: Insights & Tips", description: DESCRIPTION, path: "/blog", image: brandSocialImage("ContCave Blog") }),
};

export default function BlogPage() {
  const posts = getSortedPostsData();

  const blogJsonLd = {
    "@context": "https://schema.org",
    "@type": "Blog",
    "@id": `${SITE_URL}/blog#blog`,
    url: `${SITE_URL}/blog`,
    name: `${BRAND_NAME} Blog`,
    description: DESCRIPTION,
    inLanguage: "en-IN",
    publisher: { "@id": ORGANIZATION_ID },
    blogPost: posts.map(postSummaryJsonLd),
  };

  return (
    <main className="bg-background min-h-screen">
      <JsonLd id="blog-jsonld" data={blogJsonLd} />
      <BlogExplorer posts={posts.map(toBlogCard)} />
    </main>
  );
}
