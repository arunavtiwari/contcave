import fs from "fs";
import path from "path";

import type { BlogCard, BlogPost } from "@/types/blog";

const postsDirectory = path.join(process.cwd(), "content/posts");

const readPosts = (): BlogPost[] =>
  fs
    .readdirSync(postsDirectory)
    .filter((fileName) => fileName.endsWith(".json"))
    .map((fileName): BlogPost => JSON.parse(fs.readFileSync(path.join(postsDirectory, fileName), "utf8")))
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

let loadedPosts: BlogPost[] | undefined;

const allPosts = () => (process.env.NODE_ENV === "production" ? (loadedPosts ??= readPosts()) : readPosts());

// Posts with a future publishedAt are scheduled: hidden everywhere until that moment.
const isLive = (post: BlogPost) => new Date(post.publishedAt).getTime() <= Date.now();

export const getSortedPostsData = (): BlogPost[] => allPosts().filter(isLive);

export const findPost = (id: string): BlogPost | undefined => allPosts().find((post) => post.id === id && isLive(post));

export const postPath = (id: string) => `/blog/${id}`;

export const postModifiedAt = ({ updatedAt, publishedAt }: Pick<BlogPost, "updatedAt" | "publishedAt">) =>
  updatedAt && new Date(updatedAt) > new Date(publishedAt) ? updatedAt : publishedAt;

export const toBlogCard = ({ id, title, publishedAt, meta, categories }: BlogPost): BlogCard => ({
  id,
  title,
  publishedAt,
  meta: { description: meta.description, image: meta.image ? { url: meta.image.url } : undefined },
  categories: (categories ?? []).map((category) => category.title),
});
