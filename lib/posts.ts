import fs from "fs";
import path from "path";

import { BlogCard, BlogPost } from "@/types/blog";

const postsDirectory = path.join(process.cwd(), "content/posts");

// Posts with a future publishedAt are scheduled: hidden everywhere until that moment.
const isLive = (post: BlogPost) => new Date(post.publishedAt).getTime() <= Date.now();

export function getSortedPostsData(): BlogPost[] {
  const fileNames = fs.readdirSync(postsDirectory);

  const allPosts: BlogPost[] = fileNames.map((fileName) => {
    const fullPath = path.join(postsDirectory, fileName);
    const fileContents = fs.readFileSync(fullPath, "utf8");
    const post: BlogPost = JSON.parse(fileContents);
    return post;
  });

  return allPosts
    .filter(isLive)
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}


export function getPostData(id: string): BlogPost {
  const fullPath = path.join(postsDirectory, `${id}.json`);
  const fileContents = fs.readFileSync(fullPath, "utf8");
  const post: BlogPost = JSON.parse(fileContents);
  if (!isLive(post)) throw new Error(`Post ${id} is scheduled for ${post.publishedAt}`);
  return post;
}

export const toBlogCard = ({ id, title, publishedAt, meta, categories }: BlogPost): BlogCard => ({
  id,
  title,
  publishedAt,
  meta: { description: meta.description, image: meta.image ? { url: meta.image.url } : undefined },
  categories: (categories ?? []).map((category) => category.title),
});

export function groupPostsByCategory(posts: BlogPost[]) {
  const grouped: Record<string, BlogPost[]> = {};
  posts.forEach(post => {
    post.categories.forEach(cat => {
      if (!grouped[cat.title]) grouped[cat.title] = [];
      grouped[cat.title].push(post);
    });
  });
  return grouped;
}
