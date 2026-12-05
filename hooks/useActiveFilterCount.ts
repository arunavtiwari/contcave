"use client";

import { useSearchParams } from "next/navigation";

import { useStudioSearch } from "@/hooks/useStudioSearch";
import { TAG_KEYS } from "@/lib/search/filterTags";

export function useActiveFilterCount() {
  const params = useSearchParams();
  const active = useStudioSearch();
  return [
    ...TAG_KEYS.map((key) => Boolean(params?.get(key)?.split(",").some(Boolean))),
    Boolean(active.date),
    active.hasSets,
  ].filter(Boolean).length;
}
