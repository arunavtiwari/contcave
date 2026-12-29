"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AiFillStar } from "react-icons/ai";
import { FiMapPin } from "react-icons/fi";
import { HiOutlineChevronLeft, HiOutlineChevronRight } from "react-icons/hi";

import CardLink from "@/components/listing/CardLink";
import HeartButton from "@/components/listing/HeartButton";
import ListingTypeBadge from "@/components/listing/ListingTypeBadge";
import MediaButton from "@/components/ui/MediaButton";
import Pill from "@/components/ui/Pill";
import StoredImage from "@/components/ui/StoredImage";
import { cn, formatStatus } from "@/lib/utils";
import { SafeUser } from "@/types/user";

interface ListingCardMediaProps {
    images: string[];
    displayTitle: string;
    cardHref: string | null;
    isVerified?: boolean;
    listingType?: "STANDARD" | "CURATED";
    priceRangeMin?: number;
    priceRangeMax?: number;
    formattedPrice: number;
    hasSets?: boolean;
    isReservation?: boolean;
    showHeart?: boolean;
    listingId: string;
    currentUser?: SafeUser | null;
    onEdit?: boolean;
    allowScale?: boolean;
    reservationLifecycleStatus?: string;
    totalPrice?: number;
    priority?: boolean;
    showListingBadge?: boolean;
    distanceLabel?: string | null;
    ratingValue?: number | null;
    reviewCount?: number | null;
    linkTarget?: "_blank";
    imageSizes?: string;
    swipePhotos?: boolean;
}

export const CARD_IMAGE_SIZES = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, calc(100vw - 2rem)";

const POSITIVE_STATUSES = new Set(["CONFIRMED", "CHECKED_IN", "COMPLETED"]);

const STATUS_STYLES = {
    positive: { variant: "success", className: "text-success-text border-success/30" },
    pending: { variant: "warning", className: "text-warning-text border-warning/30" },
    negative: { variant: "destructive", className: "text-danger-text border-destructive/30" },
} as const;

const reservationStyle = (status: string) =>
    STATUS_STYLES[POSITIVE_STATUSES.has(status) ? "positive" : status === "PENDING_APPROVAL" ? "pending" : "negative"];

const ListingCardMedia: React.FC<ListingCardMediaProps> = ({
    images,
    displayTitle,
    cardHref,
    isVerified,
    listingType = "STANDARD",
    priceRangeMin,
    priceRangeMax,
    formattedPrice,
    hasSets,
    isReservation,
    showHeart,
    listingId,
    currentUser,
    onEdit,
    allowScale = true,
    reservationLifecycleStatus,
    totalPrice,
    priority = false,
    showListingBadge = false,
    distanceLabel,
    ratingValue,
    reviewCount,
    linkTarget,
    imageSizes = CARD_IMAGE_SIZES,
    swipePhotos = true,
}) => {
    const [currentIndex, setCurrentIndex] = useState(0);
    const [isImageLoaded, setIsImageLoaded] = useState(false);
    const [mountedIndexes, setMountedIndexes] = useState<number[]>(() => (images.length > 1 ? [0, 1] : [0]));
    const slideshowInterval = useRef<NodeJS.Timeout | null>(null);
    const touchStartX = useRef<number | null>(null);

    useEffect(() => {
        if (images.length <= 1) return;
        const next = (currentIndex + 1) % images.length;
        setMountedIndexes((prev) =>
            prev.includes(currentIndex) && prev.includes(next) ? prev : Array.from(new Set([...prev, currentIndex, next]))
        );
    }, [currentIndex, images.length]);

    const clearSlideshow = useCallback(() => {
        if (slideshowInterval.current) {
            clearInterval(slideshowInterval.current);
            slideshowInterval.current = null;
        }
    }, []);

    useEffect(() => clearSlideshow, [clearSlideshow]);

    const handleMouseEnter = () => {
        if (images.length <= 1) return;
        clearSlideshow();
        slideshowInterval.current = setInterval(() => {
            setCurrentIndex((prev) => (prev + 1) % images.length);
        }, 2800);
    };

    const handleMouseLeave = () => {
        clearSlideshow();
        setCurrentIndex(0);
    };

    const goToPrev = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (images.length <= 1) return;
        clearSlideshow();
        setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
    };

    const goToNext = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (images.length <= 1) return;
        clearSlideshow();
        setCurrentIndex((prev) => (prev + 1) % images.length);
    };

    const handleTouchStart = (e: React.TouchEvent) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
    };

    const handleTouchEnd = (e: React.TouchEvent) => {
        if (touchStartX.current === null || images.length <= 1) return;
        const deltaX = e.changedTouches[0].clientX - touchStartX.current;
        const SWIPE_THRESHOLD = 40;
        if (deltaX > SWIPE_THRESHOLD) {
            setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
        } else if (deltaX < -SWIPE_THRESHOLD) {
            setCurrentIndex((prev) => (prev + 1) % images.length);
        }
        touchStartX.current = null;
    };

    return (
        <div
            className="relative isolate mb-3 overflow-hidden rounded-2xl aspect-4/3 bg-muted/40 border border-foreground/5"
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            onTouchStart={swipePhotos ? handleTouchStart : undefined}
            onTouchEnd={swipePhotos ? handleTouchEnd : undefined}
        >
            <div
                className={cn(
                    "absolute inset-0 z-0 bg-muted/70 transition-opacity duration-500 pointer-events-none",
                    isImageLoaded ? "opacity-0" : "animate-pulse opacity-100"
                )}
            />

            <CardLink href={cardHref} target={linkTarget} className="block h-full w-full relative">
                <div
                    className={cn(
                        "absolute inset-0 transition-transform duration-400 ease-out",
                        allowScale && "group-hover:scale-110"
                    )}
                >
                    {mountedIndexes.filter((index) => index < images.length).map((index) => (
                        <StoredImage
                            key={index}
                            fill
                            sizes={imageSizes}
                            className={cn(
                                "object-cover transition-opacity duration-500 ease-out",
                                index === currentIndex ? "opacity-100" : "opacity-0"
                            )}
                            src={images[index]}
                            alt={index === currentIndex ? displayTitle : ""}
                            aria-hidden={index !== currentIndex}
                            preload={priority && index === 0}
                            onLoad={index === 0 ? () => setIsImageLoaded(true) : undefined}
                        />
                    ))}
                </div>

                <div className="absolute inset-0 bg-linear-to-b from-foreground/15 via-transparent to-foreground/20 opacity-60 pointer-events-none z-10" />
            </CardLink>

            {images.length > 1 && (
                <>
                    <MediaButton icon={HiOutlineChevronLeft} tone="dark" size="sm"
                        aria-label="Previous photo"
                        onClick={goToPrev}
                        className="absolute left-2 top-1/2 z-20 -translate-y-1/2 lg:hidden" />
                    <MediaButton icon={HiOutlineChevronRight} tone="dark" size="sm"
                        aria-label="Next photo"
                        onClick={goToNext}
                        className="absolute right-2 top-1/2 z-20 -translate-y-1/2 lg:hidden" />
                </>
            )}

            {showListingBadge && !reservationLifecycleStatus && (listingType === "CURATED" || isVerified) && (
                <div className="absolute left-3 top-3 z-20">
                    <ListingTypeBadge listingType={listingType === "CURATED" ? "CURATED" : "STANDARD"} />
                </div>
            )}

            {reservationLifecycleStatus && (
                <div className={`absolute left-3 top-3 z-20 transition-transform ${allowScale ? "group-hover:scale-110" : ""}`}>
                    <Pill
                        label={formatStatus(reservationLifecycleStatus)}
                        variant={reservationStyle(reservationLifecycleStatus).variant}
                        size="xs"
                        className={cn("bg-background/80 backdrop-blur-md font-semibold text-[11px] px-3 border", reservationStyle(reservationLifecycleStatus).className)}
                    />
                </div>
            )}

            <Pill
                label={
                    <div className="flex gap-1 items-center font-medium">
                        {listingType === "CURATED" ? (
                            priceRangeMin && priceRangeMax ? (
                                <>
                                    <span className="text-[10px] opacity-70">Est.</span>
                                    <span className="text-xs">₹{priceRangeMin.toLocaleString("en-IN")}{priceRangeMax !== priceRangeMin && `–${priceRangeMax.toLocaleString("en-IN")}`}</span>
                                    <span className="text-[10px] opacity-70">/ hr</span>
                                </>
                            ) : (
                                <span className="text-xs">Enquire</span>
                            )
                        ) : (
                            <>
                                {hasSets && !isReservation && <span className="text-[10px] opacity-70">From</span>}
                                <span className="text-xs">₹{(totalPrice ?? formattedPrice).toLocaleString("en-IN")}</span>
                                {!isReservation && <span className="text-[10px] opacity-70">/ hr</span>}
                            </>
                        )}
                    </div>
                }
                variant="glass"
                size="sm"
                className="absolute bottom-3 right-3 z-20"
            />

            {(distanceLabel || ratingValue != null) && (
                <div className="absolute bottom-3 left-3 z-20 flex items-center gap-1.5">
                    {distanceLabel && (
                        <div className="flex items-center gap-1 rounded-full bg-foreground/80 px-2 py-1 text-[11px] font-semibold text-background backdrop-blur-md md:hidden">
                            <FiMapPin size={11} aria-hidden="true" />
                            {distanceLabel}
                        </div>
                    )}
                    {ratingValue != null && (
                        <Pill
                            variant="glass"
                            size="sm"
                            icon={AiFillStar}
                            className="[&>svg]:text-foreground"
                            label={
                                <span className="flex items-center gap-1 text-xs">
                                    <span className="sr-only">Rated</span>
                                    {ratingValue.toFixed(1)}
                                    <span className="sr-only">out of 5</span>
                                    {!!reviewCount && <span className="text-[10px] opacity-70">({reviewCount}<span className="sr-only"> reviews</span>)</span>}
                                </span>
                            }
                        />
                    )}
                </div>
            )}

            {!onEdit && showHeart && (
                <div className="absolute top-3 right-3 z-30">
                    <HeartButton listingId={listingId} currentUser={currentUser} />
                </div>
            )}

            {images.length > 1 && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 opacity-100 transition-all duration-300 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100">
                    {images.map((_, i) => (
                        <div
                            key={i}
                            className={`h-1 rounded-full transition-all duration-300 ${i === currentIndex ? "bg-white w-4" : "bg-white/40 w-1"
                                }`}
                        />
                    ))}
                </div>
            )}
        </div>
    );
};

export default React.memo(ListingCardMedia);
