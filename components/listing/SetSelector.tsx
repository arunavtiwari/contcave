"use client";

import Image from "next/image";
import { useState } from "react";
import { HiOutlineChevronLeft, HiOutlineChevronRight } from "react-icons/hi";
import { IoInformationCircleOutline } from "react-icons/io5";

import SetDetailModal from "@/components/listing/SetDetailModal";
import Button from "@/components/ui/Button";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, useCarousel } from "@/components/ui/Carousel";
import Checkbox from "@/components/ui/Checkbox";
import Heading from "@/components/ui/Heading";
import MediaButton from "@/components/ui/MediaButton";
import { isRichTextEmpty } from "@/lib/richText";
import { Package } from "@/types/package";
import { ListingSet } from "@/types/set";

interface SetSelectorProps {
    sets: ListingSet[];
    selectedSetIds: string[];
    onSetToggle: (setId: string) => void;
    onBookEntireStudio?: () => void;
    includedSetId: string | null;
    pricingType: "FIXED" | "HOURLY" | null;
    hours?: number;

    disabled?: boolean;
    selectedPackage?: Package | null;
    availableSetIds?: string[];
}

const INR = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
});

const SETS_CAROUSEL = { align: "start", containScroll: "trimSnaps", breakpoints: { "(min-width: 768px)": { slidesToScroll: 2 } } } as const;

/** Arrows appear only when there is more to scroll to, as before. */
function SetArrows({ showNext }: { showNext: boolean }) {
    const { canScrollPrev, canScrollNext } = useCarousel();
    return (
        <>
            {canScrollPrev && (
                <CarouselPrevious icon={HiOutlineChevronLeft} tone="light" size="sm" aria-label="Scroll left" className="absolute left-1 top-1/2 -translate-y-1/2 z-20" />
            )}
            {canScrollNext && showNext && (
                <CarouselNext icon={HiOutlineChevronRight} tone="light" size="sm" aria-label="Scroll right" className="absolute right-1 top-1/2 -translate-y-1/2 z-20" />
            )}
        </>
    );
}

export default function SetSelector({
    sets,
    selectedSetIds,
    onSetToggle,
    onBookEntireStudio,
    includedSetId,
    pricingType,
    hours = 1,

    disabled = false,
    selectedPackage,
    availableSetIds = [],
}: SetSelectorProps) {
    const [modalSet, setModalSet] = useState<ListingSet | null>(null);

    const getSetPrice = (set: ListingSet) => {
        if (set.id === includedSetId) {
            return { label: "Included", amount: 0 };
        }

        if (selectedPackage) {
            return { label: "Package pricing", amount: 0 };
        }

        if (pricingType === "HOURLY") {
            const total = set.price * hours;
            return {
                label: `+${INR.format(set.price)}/hr`,
                amount: total,
            };
        }

        return {
            label: `+${INR.format(set.price)}`,
            amount: set.price,
        };
    };

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <Heading
                    as="h2"
                    title="Select sets"
                    variant="h5"
                />
                {onBookEntireStudio && !selectedPackage && (
                    <Button fit onClick={onBookEntireStudio} label="Book the entire studio" />
                )}
            </div>

            <Carousel opts={SETS_CAROUSEL} className="overflow-hidden">
                <SetArrows showNext={sets.length >= 3} />
                <CarouselContent className="gap-4 px-1">
                    {sets.map((set) => {
                        const isSelected = selectedSetIds.includes(set.id);

                        const isEligible = !selectedPackage ||
                            !selectedPackage.eligibleSetIds ||
                            selectedPackage.eligibleSetIds.length === 0 ||
                            selectedPackage.eligibleSetIds.includes(set.id);

                        const isAvailable = availableSetIds.includes(set.id);

                        const isDisabled = !isAvailable || !isEligible || disabled;

                        return (
                            <CarouselItem key={set.id} className="basis-64">
                                <div className="py-2">
                                    <div
                                        className={`
                                            relative w-full aspect-video rounded-xl overflow-hidden cursor-pointer group transition-all border-2
                                            ${isSelected ? "border-foreground" : "border-transparent"}
                                            ${isDisabled ? "opacity-50 cursor-not-allowed" : ""}
                                        `}
                                    >
                                        <button
                                            type="button"
                                            aria-label={`${isSelected ? "Deselect" : "Select"} ${set.name}`}
                                            aria-pressed={isSelected}
                                            disabled={isDisabled}
                                            onClick={() => onSetToggle(set.id)}
                                            className="absolute inset-0 z-5"
                                        />
                                        {set.images.length > 0 ? (
                                            <Image src={set.images[0]} alt={set.name} fill sizes="220px" className="object-cover transition group-hover:scale-105" />
                                        ) : (
                                            <div className="w-full h-full bg-muted flex items-center justify-center">
                                                <span className="text-xs text-muted-foreground">No Image</span>
                                            </div>
                                        )}

                                        {/* Selection overlay (no text — name shown below card) */}
                                        {isSelected && (
                                            <div className="absolute inset-0 bg-foreground/30" />
                                        )}

                                        {/* Checkbox top-right */}
                                        <div className="absolute top-2 right-2 z-10">
                                            <Checkbox
                                                aria-label={`${isSelected ? "Deselect" : "Select"} ${set.name}`}
                                                checked={isSelected}
                                                disabled={isDisabled}
                                                onCheckedChange={() => onSetToggle(set.id)}
                                            />
                                        </div>

                                        {/* Info icon bottom-left → opens detail modal */}
                                        {(!isRichTextEmpty(set.description) || set.images.length > 1) && (
                                            <MediaButton icon={IoInformationCircleOutline} tone="light" size="xs"
                                                onClick={(e) => { e.stopPropagation(); setModalSet(set); }}
                                                className="absolute bottom-2 left-2 z-10"
                                                aria-label="View set details" />
                                        )}

                                        {!isAvailable && (
                                            <div className="absolute inset-0 bg-background/60 backdrop-blur-[1px] flex items-center justify-center z-20">
                                                <span className="text-xs font-bold text-danger-text bg-background/80 px-2 py-1 rounded-md">Unavailable</span>
                                            </div>
                                        )}
                                    </div>

                                    {/* Name + price below card */}
                                    <div className="mt-1.5 px-0.5 flex items-center justify-between gap-2">
                                        <p className="text-xs font-medium text-foreground truncate">{set.name}</p>
                                        <p className="text-xs text-muted-foreground shrink-0">{getSetPrice(set).label}</p>
                                    </div>
                                </div>
                            </CarouselItem>
                        );
                    })}
                </CarouselContent>
            </Carousel>

            {sets.length === 0 && (
                <p className="text-center text-muted-foreground py-8">
                    No sets available for this listing
                </p>
            )}

            <SetDetailModal
                isOpen={!!modalSet}
                onClose={() => setModalSet(null)}
                set={modalSet}
                isSelected={modalSet ? selectedSetIds.includes(modalSet.id) : false}
                onToggle={() => modalSet && onSetToggle(modalSet.id)}
                priceLabel={modalSet ? getSetPrice(modalSet).label : ""}
                isAvailable={modalSet ? availableSetIds.includes(modalSet.id) : false}
                isEligible={modalSet ? (!selectedPackage || !selectedPackage.eligibleSetIds || selectedPackage.eligibleSetIds.length === 0 || selectedPackage.eligibleSetIds.includes(modalSet.id)) : false}
            />
        </div>
    );
}
