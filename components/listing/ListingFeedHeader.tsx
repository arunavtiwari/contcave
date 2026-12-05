"use client";

import BrowseResultLine from "@/components/listing/BrowseResultLine";
import LocationCombobox from "@/components/listing/LocationCombobox";
import LocationSheet from "@/components/listing/LocationSheet";
import SortMenu from "@/components/listing/SortMenu";
import { useFeedSummary } from "@/hooks/useFeedSummary";

const NEARBY_LABELS = new Set(["nearby", "you", "current location"]);

export default function ListingFeedHeader({ title = "Explore studios" }: { title?: string | null }) {
    const { nearLabel } = useFeedSummary();

    const heading = () => {
        if (!nearLabel) return title;
        return NEARBY_LABELS.has(nearLabel.toLowerCase().trim()) ? "Studios nearby" : `Studios near ${nearLabel}`;
    };

    return (
        <>
            <div className="mb-3 flex flex-col md:mb-6 md:flex-row md:items-center md:justify-between md:gap-6">
                <div className="min-w-0 md:max-w-[45%]">
                    {title !== null && (
                        <h1 className="truncate text-xl font-bold tracking-tight text-foreground max-md:sr-only sm:text-2xl">
                            {heading()}
                        </h1>
                    )}
                    <BrowseResultLine />
                </div>

                <div className="hidden min-w-0 flex-1 items-center justify-end gap-2 md:flex">
                    <LocationCombobox />
                    <SortMenu />
                </div>
            </div>

            <LocationSheet />
        </>
    );
}
