import Image from "next/image";
import Link from "next/link";

import { DetailLabel } from "@/components/ui/DetailList";
import { inlineParts } from "@/lib/blogInline";
import type { BlogPost } from "@/types/blog";

const LINK_CLASS = "font-medium text-foreground underline decoration-foreground/30 underline-offset-4 transition hover:decoration-foreground";

const renderInline = (content = "") =>
  inlineParts(content).map(({ text, href, index }) => {
    if (!href) return text;
    return href.startsWith("/") ? (
      <Link key={index} href={href} className={LINK_CLASS}>{text}</Link>
    ) : (
      <a key={index} href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>{text}</a>
    );
  });

function PostBlock({ block }: { block: BlogPost["layout"][number] }) {
  switch (block.blockType) {
    case "heading":
      return (
        <h2
          id={`h-${block.id}`}
          data-toc={block.content}
          className="mt-6 scroll-mt-32 text-[clamp(1.35rem,2.4vw,1.7rem)] font-bold leading-snug tracking-tight text-foreground lg:scroll-mt-28"
        >
          {block.content}
        </h2>
      );
    case "paragraph":
      return <p className="text-foreground/80">{renderInline(block.content)}</p>;
    case "quote":
      return (
        <blockquote className="border-l-2 border-foreground py-1 pl-6 text-xl font-medium leading-snug text-foreground">
          {renderInline(block.content)}
        </blockquote>
      );
    case "image":
      return block.src ? (
        <figure className="flex flex-col gap-2">
          <div className="group relative aspect-video w-full overflow-hidden rounded-2xl border border-border">
            <Image
              src={block.src}
              alt={block.alt || ""}
              fill
              sizes="(max-width: 768px) 100vw, 768px"
              className="object-cover transition-transform duration-500 group-hover:scale-105"
            />
          </div>
          {block.alt ? <figcaption className="text-center text-xs text-muted-foreground">{block.alt}</figcaption> : null}
        </figure>
      ) : null;
    case "list":
      return (
        <ul className="flex flex-col gap-2.5">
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
}

export default function PostBody({ layout, tags }: Pick<BlogPost, "layout" | "tags">) {
  return (
    <article className="flex flex-col gap-6 text-[1.05rem] leading-relaxed">
      {layout.map((block) => <PostBlock key={block.id} block={block} />)}

      {tags?.length ? (
        <div className="mt-6 border-t border-border pt-8">
          <DetailLabel className="mb-4">Related topics</DetailLabel>
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <span key={tag} className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
                {tag}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </article>
  );
}
