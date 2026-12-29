import Link from "next/link";
import { FiArrowRight } from "react-icons/fi";

import { DetailLabel } from "@/components/ui/DetailList";
import StoredImage from "@/components/ui/StoredImage";
import type { BlogStudios } from "@/lib/blogStudios";

export default function PostStudios({ studios, city }: BlogStudios) {
  return (
    <section aria-labelledby="blog-studios-heading" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <DetailLabel>Book a space</DetailLabel>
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
              className="group block h-full overflow-hidden rounded-3xl border border-border bg-background transition duration-300 hover:-translate-y-1 hover:border-foreground/20 focus-visible:border-foreground focus-visible:outline-none"
            >
              {studio.image ? (
                <div className="relative aspect-4/3 w-full overflow-hidden">
                  <StoredImage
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
  );
}
