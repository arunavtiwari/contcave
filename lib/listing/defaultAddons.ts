import type { Addon } from "@/types/addon";

const ARTWORK_BY_NAME = new Map([
  ["Continuous LED Light", "continuous-led-light"],
  ["Softboxes (Various Sizes)", "softbox"],
  ["Video Light", "video-light"],
  ["Scrim/Skimmer", "scrim"],
  ["RGB Stick", "rgb-stick"],
  ["Barn Door & Snoot", "barn-doors"],
  ["Honeycomb grid", "honeycomb-grid"],
  ["Snoots & Reflectors", "snoot"],
  ["Beaufy dish", "beauty-dish"],
  ["Greenscreen", "greenscreen"],
  ["Boom Stands", "boom-stand"],
  ["Light-stands", "light-stand"],
  ["Reflectors (5 in 1)", "reflector"],
]);

export const DEFAULT_ADDONS: Addon[] = [...ARTWORK_BY_NAME.keys()].map((name) => ({ name, price: 0, qty: 0, imageUrl: "" }));

/** Older listings saved shop and search-result photos with their add-ons. */
const HOTLINKED_PHOTO = /^https:\/\/(?:m\.media-amazon\.com|encrypted-tbn\d\.gstatic\.com)\//;

/** The host's own photo, or our artwork for a standard add-on. */
export function addonImage({ name, imageUrl }: Pick<Addon, "name" | "imageUrl">): string {
  if (imageUrl?.trim() && !HOTLINKED_PHOTO.test(imageUrl)) return imageUrl;
  const artwork = ARTWORK_BY_NAME.get(name);
  return artwork ? `/images/addons/${artwork}.svg` : "";
}
