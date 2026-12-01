/**
 * Brands whose content has been shot at ContCave spaces, shown in the brand strip.
 * Add `logo` (a monochrome SVG/PNG under /public/images/brands/) to show a logo instead of the name;
 * only use logos the brand has approved for this.
 */
export type ShotBrand = { name: string; logo?: string };

export const BRANDS_SHOT: ShotBrand[] = [
    { name: "Nykaa" },
    { name: "Tata CLiQ Luxury" },
    { name: "Malabar Gold & Diamonds" },
    { name: "Leverage Edu" },
    { name: "1000x Media" },
    { name: "AYSH" },
    { name: "KAZO" },
];
