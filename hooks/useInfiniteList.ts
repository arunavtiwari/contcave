"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { appendPage, hasMorePages, type ListPage } from "@/lib/infiniteList";

export type InfiniteStatus = "idle" | "loading" | "error";

type Options<T> = {
  initial: ListPage<T>;
  loadPage: (page: number) => Promise<ListPage<T>>;
  paused?: boolean;
  followInitial?: boolean;
  onLoaded?: (next: ListPage<T>, firstNewId: string | undefined) => void;
};

const PREFETCH_MARGIN = "800px 0px";

export function useInfiniteList<T extends { id: string }>({
  initial,
  loadPage,
  paused = false,
  followInitial = false,
  onLoaded,
}: Options<T>) {
  const [list, setList] = useState(initial);
  const [status, setStatus] = useState<InfiniteStatus>("idle");
  const loadingRef = useRef(false);
  const generationRef = useRef(0);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const hasMore = hasMorePages(list);

  const replace = useCallback((next: ListPage<T>) => {
    generationRef.current += 1;
    loadingRef.current = false;
    setList(next);
    setStatus("idle");
  }, []);

  useEffect(() => {
    if (followInitial) replace(initial);
  }, [followInitial, initial, replace]);

  const loadMore = useCallback(async () => {
    if (loadingRef.current || !hasMorePages(list)) return;
    const generation = generationRef.current;
    loadingRef.current = true;
    setStatus("loading");
    try {
      const next = await loadPage(list.page + 1);
      if (generation !== generationRef.current) return;
      const shownIds = new Set(list.items.map((item) => item.id));
      onLoaded?.(next, next.items.find((item) => !shownIds.has(item.id))?.id);
      setList(appendPage(list, next));
      setStatus("idle");
    } catch (error) {
      if (generation !== generationRef.current) return;
      console.error("Failed to load the next page", error);
      setStatus("error");
    } finally {
      if (generation === generationRef.current) loadingRef.current = false;
    }
  }, [list, loadPage, onLoaded]);

  useEffect(() => {
    const element = sentinelRef.current;
    if (!element || paused || status !== "idle" || !hasMore) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && void loadMore(), {
      rootMargin: PREFETCH_MARGIN,
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [loadMore, paused, status, hasMore]);

  const retry = useCallback(() => void loadMore(), [loadMore]);

  return { list, status, hasMore, sentinelRef, retry, replace };
}
