"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { z } from "zod";

import ListingFeed from "@/components/listing/ListingFeed";
import InfiniteListFooter from "@/components/ui/InfiniteListFooter";
import { useInfiniteList } from "@/hooks/useInfiniteList";
import type { ListPage } from "@/lib/infiniteList";
import { type BrowseSort } from "@/lib/listing/browseSort";
import { type FeedLanding, feedRequestPath, pageAtLine } from "@/lib/listing/feedRequest";
import { type FeedAnchor, type FeedSnapshot, readFeedSnapshot, writeFeedSnapshot } from "@/lib/listing/feedSnapshot";
import { pagePath, type SearchParams } from "@/lib/pagination";
import type { StudioFeedItem, StudioFeedPage } from "@/types/listing";
import type { SafeUser } from "@/types/user";

type Props = {
  feed: StudioFeedPage;
  page: number;
  path: string;
  searchParams: SearchParams;
  landing?: FeedLanding;
  order?: BrowseSort;
  currentUser?: SafeUser | null;
  nearLabel?: string;
};

type LoadedPage = FeedSnapshot<StudioFeedItem>["loaded"][number];

const SAVE_EVERY_MS = 250;
const RESTORE_FRAMES = 30;
const RESTORE_GIVE_UP_MS = 2_000;

function topCard(grid: HTMLElement | null): FeedAnchor | null {
  for (const card of grid?.querySelectorAll<HTMLElement>("[data-feed-id]") ?? []) {
    const { top, bottom } = card.getBoundingClientRect();
    if (bottom > 0 && card.dataset.feedId) return { id: card.dataset.feedId, offset: top };
  }
  return null;
}

function scrollToAnchor(grid: HTMLElement | null, anchor: FeedAnchor) {
  const card = grid?.querySelector(`[data-feed-id="${CSS.escape(anchor.id)}"]`);
  if (!card) return false;
  window.scrollTo(0, card.getBoundingClientRect().top + window.scrollY - anchor.offset);
  return true;
}

const currentUrl = () => `${window.location.pathname}${window.location.search}`;

const feedResponseSchema = z.object({
  success: z.literal(true),
  data: z.object({ items: z.array(z.object({ id: z.string() }).passthrough()), totalPages: z.number().int().nonnegative() }),
});

async function fetchFeedPage(href: string, page: number): Promise<ListPage<StudioFeedItem>> {
  const response = await fetch(href, { cache: "no-store" });
  if (!response.ok) throw new Error(`Feed request failed: ${response.status}`);
  const { data } = feedResponseSchema.parse(await response.json());
  return { items: data.items as StudioFeedItem[], page, totalPages: data.totalPages };
}

export default function InfiniteFeed({ feed, page, path, searchParams, landing, order, currentUser, nearLabel }: Props) {
  const [loaded, setLoaded] = useState<LoadedPage[]>(() => (feed.items[0] ? [{ page, firstId: feed.items[0].id }] : []));
  const gridRef = useRef<HTMLDivElement>(null);
  const [restoreAnchor, setRestoreAnchor] = useState<FeedAnchor | null>(null);
  const isRestoring = restoreAnchor !== null;
  const feedKey = `${pagePath(path, 1, searchParams)}|${landing?.place ?? ""}|${landing?.category ?? ""}`;

  const loadPage = useCallback(
    (target: number) => fetchFeedPage(feedRequestPath(target, searchParams, landing), target),
    [searchParams, landing]
  );
  const onLoaded = useCallback((next: ListPage<StudioFeedItem>, firstId: string | undefined) => {
    if (next.items.length) setLoaded((pages) => [...pages, { page: next.page, firstId }]);
  }, []);
  const studios = useInfiniteList({
    initial: { items: feed.items, page, totalPages: feed.totalPages },
    loadPage,
    paused: isRestoring,
    onLoaded,
  });
  const { list, replace } = studios;
  const { items, totalPages } = list;

  const firstPage = loaded[0]?.page ?? page;
  const lastPage = list.page;

  useEffect(() => {
    const snapshot = readFeedSnapshot<StudioFeedItem>(window.sessionStorage, feedKey, currentUrl());
    if (!snapshot) return;
    writeFeedSnapshot(window.sessionStorage, feedKey, { ...snapshot, returnPending: false });
    setRestoreAnchor(snapshot.anchor);
    replace({ items: snapshot.items, page: snapshot.loaded.at(-1)?.page ?? page, totalPages: snapshot.totalPages });
    setLoaded(snapshot.loaded);
  }, [feedKey, page, replace]);

  useLayoutEffect(() => {
    if (!restoreAnchor || !scrollToAnchor(gridRef.current, restoreAnchor)) return;
    let frames = 0;
    let frame = requestAnimationFrame(function hold() {
      scrollToAnchor(gridRef.current, restoreAnchor);
      if (++frames < RESTORE_FRAMES) frame = requestAnimationFrame(hold);
      else setRestoreAnchor(null);
    });
    const release = () => setRestoreAnchor(null);
    const events = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    events.forEach((name) => window.addEventListener(name, release, { once: true, passive: true }));
    return () => {
      cancelAnimationFrame(frame);
      events.forEach((name) => window.removeEventListener(name, release));
    };
  }, [restoreAnchor, items]);

  useEffect(() => {
    if (!restoreAnchor) return;
    const timer = window.setTimeout(() => setRestoreAnchor(null), RESTORE_GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [restoreAnchor]);

  const stateRef = useRef({ items, loaded, totalPages });
  const positionRef = useRef<{ url: string; anchor: FeedAnchor | null }>({ url: "", anchor: null });
  const leavingToStudioRef = useRef(false);
  useEffect(() => {
    stateRef.current = { items, loaded, totalPages };
  }, [items, loaded, totalPages]);

  useEffect(() => {
    let lastSavedAt = 0;
    positionRef.current = { url: currentUrl(), anchor: topCard(gridRef.current) };
    const save = () => {
      lastSavedAt = Date.now();
      writeFeedSnapshot(window.sessionStorage, feedKey, {
        ...stateRef.current,
        ...positionRef.current,
        returnPending: leavingToStudioRef.current,
        savedAt: Date.now(),
      });
    };
    const onScroll = () => {
      if (window.location.pathname !== path) return;
      positionRef.current = { url: currentUrl(), anchor: topCard(gridRef.current) };
      if (Date.now() - lastSavedAt > SAVE_EVERY_MS) save();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", save);
    return () => {
      save();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", save);
    };
  }, [feedKey, path]);

  useEffect(() => {
    let frame = 0;
    let shownPage = page;
    const syncUrl = () => {
      const grid = gridRef.current;
      if (!grid || loaded.length < 2) return;
      const starts = loaded.flatMap(({ page: number, firstId }) => {
        const card = firstId ? grid.querySelector(`[data-feed-id="${CSS.escape(firstId)}"]`) : null;
        return card ? [{ page: number, top: card.getBoundingClientRect().top }] : [];
      });
      const current = pageAtLine(starts, window.innerHeight / 2);
      if (current === null || current === shownPage) return;
      shownPage = current;
      window.history.replaceState(null, "", pagePath(path, current, searchParams));
      positionRef.current = { url: currentUrl(), anchor: topCard(grid) };
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(syncUrl);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, [loaded, page, path, searchParams]);

  return (
    <div>
      {firstPage > 1 && (
        <a href={pagePath(path, firstPage - 1, searchParams)} rel="prev" className="sr-only">
          Earlier studios
        </a>
      )}

      <div
        ref={gridRef}
        onClickCapture={(event) => {
          if (event.target instanceof Element && event.target.closest("a[href]")) leavingToStudioRef.current = true;
        }}
      >
        <ListingFeed page={{ ...feed, items }} order={order} currentUser={currentUser} nearLabel={nearLabel} />
      </div>

      {studios.hasMore && (
        <a href={pagePath(path, lastPage + 1, searchParams)} rel="next" className="sr-only">
          More studios
        </a>
      )}
      <InfiniteListFooter sentinelRef={studios.sentinelRef} status={studios.status} onRetry={studios.retry} noun="studios" />
    </div>
  );
}
