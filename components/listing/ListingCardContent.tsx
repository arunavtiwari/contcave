"use client";

import React from "react";
import { FiMapPin } from "react-icons/fi";

import CardLink from "@/components/listing/CardLink";
import Heading from "@/components/ui/Heading";
import Pill from "@/components/ui/Pill";

interface ListingCardContentProps {
    displayTitle: string;
    cardHref: string | null;
    locationLabel: string;
    carpetArea?: number;
    maximumPax?: number;
    lightsIncluded?: boolean;
    reservationDate?: string;
    reservationTime?: string;
    distanceLabel?: string | null;
    locality?: string | null;
    linkTarget?: "_blank";
}

const ListingCardContent: React.FC<ListingCardContentProps> = ({
    displayTitle,
    cardHref,
    locationLabel,
    carpetArea,
    maximumPax,
    lightsIncluded,
    reservationDate,
    reservationTime,
    distanceLabel,
    locality,
    linkTarget,
}) => {
    const locationLine = reservationDate
        ? `${reservationDate}${reservationTime ? ` • ${reservationTime}` : ""}`
        : locationLabel;

    const chips: { label: string; key: string }[] = [];
    if (carpetArea && carpetArea > 0) chips.push({ key: "area", label: `${carpetArea.toLocaleString("en-IN")} sq ft` });
    if (maximumPax && maximumPax > 0) chips.push({ key: "pax", label: `${maximumPax} pax` });

    return (
        <div className="px-1 pt-1 pb-1">
            <div className="flex items-start justify-between gap-3">
                {chips.length > 0 && (
                    <div className="flex min-w-0 items-center gap-1.5">
                        {chips.map((chip) => (
                            <Pill key={chip.key} label={chip.label} variant="outline" size="xs" className="whitespace-nowrap" />
                        ))}
                    </div>
                )}

                {distanceLabel ? (
                    <>
                        <p className="hidden shrink-0 items-center gap-1 pt-1 text-[11px] font-bold leading-none text-foreground md:flex">
                            <FiMapPin size={11} aria-hidden="true" />
                            {distanceLabel}
                        </p>
                        <p className="max-w-[55%] shrink-0 truncate pt-1.5 text-[11px] font-medium leading-none text-muted-foreground md:hidden">
                            {locality ?? locationLine}
                        </p>
                    </>
                ) : (
                    <p className="max-w-[45%] shrink-0 truncate pt-1.5 text-xs font-medium text-muted-foreground leading-none">
                        {locationLine}
                    </p>
                )}
            </div>

            <CardLink href={cardHref} target={linkTarget} className="block mt-2">
                <Heading
                    as="h3"
                    title={displayTitle}
                    variant="h6"
                    className="text-[13px] leading-snug line-clamp-2 min-h-9"
                />
            </CardLink>

            {distanceLabel && locality && (
                <p className="mt-1 hidden truncate text-[13px] text-muted-foreground md:block">{locality}</p>
            )}

            {lightsIncluded && (
                <Pill label="Lights included" variant="success" size="xs" className="mt-1.5" />
            )}

        </div>
    );
};

export default React.memo(ListingCardContent);