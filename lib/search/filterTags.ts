import { AESTHETICS, USE_CASES } from "@/lib/taxonomy";

export const TAG_FILTERS = [
  { key: "type", label: "Shoot type", vocab: USE_CASES },
  { key: "aesthetics", label: "Aesthetics", vocab: AESTHETICS },
] as const;

export type TagKey = (typeof TAG_FILTERS)[number]["key"] | "setFeatures";

export const TAG_KEYS: TagKey[] = [...TAG_FILTERS.map((filter) => filter.key), "setFeatures"];
