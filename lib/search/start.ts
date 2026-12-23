import "server-only";

import { matchesCategory, STUDIO_CATEGORIES } from "@/lib/listing/categories";
import {
    type CityEntry,
    coveredPlaces,
    getPlaces,
    isCategoryPublished,
    listingsIn,
    type Places,
    type PublishedListing,
} from "@/lib/listing/cities";
import { cityCategoryPath, cityPath } from "@/lib/listing/cityPaths";
import { coverStudios } from "@/lib/listing/placePage";
import { SEARCH_CONFIG } from "@/lib/search/config";
import type { SearchStart } from "@/lib/search/types";
import { pluralize } from "@/lib/strings";

/** Each studio type once, in the place that lists the most of it, biggest first. */
const topCategories = (places: CityEntry[]) =>
    STUDIO_CATEGORIES
        .flatMap((category) => {
            const [place] = places
                .filter((entry) => isCategoryPublished(entry, category))
                .sort((a, b) => b.categoryCounts[category.slug] - a.categoryCounts[category.slug]);
            return place ? [{ category, place, count: place.categoryCounts[category.slug] }] : [];
        })
        .sort((a, b) => b.count - a.count)
        .slice(0, SEARCH_CONFIG.start.types);

const topCities = (places: CityEntry[]) =>
    [...places].sort((a, b) => b.count - a.count).slice(0, SEARCH_CONFIG.start.cities);

export function buildSearchStart(places: Places): SearchStart {
    const covered = coveredPlaces(places);
    const shown = new Set<string>();

    const freshCover = (studios: PublishedListing[]) => {
        const covers = coverStudios(studios);
        const studio = covers.find(({ id }) => !shown.has(id)) ?? covers[0];
        if (!studio) return null;
        shown.add(studio.id);
        return studio.imageSrc[0];
    };

    return {
        types: topCategories(covered).map(({ category, place, count }) => ({
            href: cityCategoryPath(place.city, category),
            title: category.name,
            detail: `${place.city} · ${pluralize(count, "studio")}`,
            image: freshCover(listingsIn(places, place).filter((studio) => matchesCategory(studio, category))),
        })),
        cities: topCities(covered).map((place) => ({
            href: cityPath(place.city),
            title: place.city,
            detail: pluralize(place.count, "studio"),
            image: freshCover(listingsIn(places, place)),
        })),
    };
}

export const getSearchStart = async () => buildSearchStart(await getPlaces());
