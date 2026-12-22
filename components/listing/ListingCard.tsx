"use client";

import React, { useMemo } from "react";

import ListingCardActions from "@/components/listing/ListingCardActions";
import ListingCardContent from "@/components/listing/ListingCardContent";
import ListingCardMedia from "@/components/listing/ListingCardMedia";
import ListingCardSkeleton from "@/components/listing/ListingCardSkeleton";
import TiltSurface from "@/components/listing/TiltSurface";
import useCities from "@/hooks/useCities";
import { formatTimeString } from "@/lib/chat/bookingDisplay";
import { formatDistanceKm } from "@/lib/listing/browseLocation";
import { formatISTDate } from "@/lib/utils";
import {
  formatPrice,
  getDisplayTitle,
  getListingHref,
  getLocationLabel,
  normalizeImages,
} from "@/lib/utils/listing-client";
import type { ListingCardData } from "@/types/listing";
import { SafeReservation } from "@/types/reservation";
import { SafeUser } from "@/types/user";

interface ListingCardProps {
  data?: ListingCardData;
  isLoading?: boolean;
  reservation?: SafeReservation;
  onEdit?: (id: string) => void;
  onApprove?: (id: string) => void;
  onChat?: (id: string) => void;
  onDelete?: (id: string) => void;
  onCancelBooking?: (reservation: SafeReservation) => void;
  onReject?: (id: string) => void;
  onCheckIn?: (id: string) => void;
  onComplete?: (id: string) => void;
  onNoShow?: (id: string) => void;
  onExtend?: (reservation: SafeReservation) => void;
  onAddCharge?: (reservation: SafeReservation, type: "SERVICE" | "DAMAGE") => void;
  onShowInfo?: (reservation: SafeReservation) => void;
  actionId?: string;
  disabled?: boolean;
  actionLabel?: string;
  currentUser?: SafeUser | null;
  className?: string;
  showHeart?: boolean;
  showRating?: boolean;
  useTilt?: boolean;
  hideActions?: boolean;
  allowScale?: boolean;
  isHost?: boolean;
  priority?: boolean;
  showListingBadge?: boolean;
  showDistance?: boolean;
  swipePhotos?: boolean;
}

const ListingCard: React.FC<ListingCardProps> = ({
  data,
  isLoading,
  reservation,
  onEdit,
  onApprove,
  onChat,
  onDelete,
  onCancelBooking,
  onReject,
  onCheckIn,
  onComplete,
  onNoShow,
  onExtend,
  onAddCharge,
  onShowInfo,
  actionId,
  disabled,
  actionLabel,
  currentUser,
  className = "",
  showHeart,
  showRating = true,
  useTilt = false,
  hideActions = false,
  allowScale = true,
  isHost = false,
  priority = false,
  showListingBadge = false,
  showDistance = false,
  swipePhotos,
}) => {
  const shouldShowHeart = showHeart ?? (!isHost && !reservation && !onEdit);
  const { getByValue } = useCities();

  const distanceLabel = useMemo(
    () => (showDistance && typeof data?.distanceKm === "number" ? formatDistanceKm(data.distanceKm) : null),
    [showDistance, data?.distanceKm]
  );

  const displayTitle = useMemo(() => getDisplayTitle(data), [data]);
  const locationLabel = useMemo(() => getLocationLabel(data, getByValue), [data, getByValue]);
  const images = useMemo(() => normalizeImages(data?.imageSrc || data?.image), [data?.imageSrc, data?.image]);
  const formattedPrice = useMemo(() => formatPrice(data?.price ?? undefined, reservation), [reservation, data?.price]);
  const ratingValue = useMemo(() => data?.avgReviewRating || data?.rating, [data?.avgReviewRating, data?.rating]);
  const cardHref = useMemo(() => getListingHref(data, onEdit, currentUser), [data, onEdit, currentUser]);

  const reservationDate = useMemo(() =>
    reservation?.startDate ? formatISTDate(reservation.startDate, { day: "numeric", month: "short" }) : undefined
    , [reservation?.startDate]);

  const reservationTime = useMemo(
    () => (reservation?.startTime ? formatTimeString(reservation.startTime) : undefined),
    [reservation?.startTime]
  );

  if (isLoading) {
    return (
      <ListingCardSkeleton
        hideActions={hideActions}
        isReservation={!!reservation}
        isHost={isHost}
      />
    );
  }

  const Surface = useTilt ? TiltSurface : "div";

  return (
    <div
      style={useTilt ? { perspective: "1200px" } : undefined}
      className={`group select-none ${cardHref ? "cursor-pointer" : ""} ${className}`}
    >
      <Surface className="flex flex-col w-full relative">
        <ListingCardMedia
          images={images}
          displayTitle={displayTitle}
          cardHref={cardHref}
          isVerified={data?.status === "VERIFIED" || data?.verified}
          listingType={data?.listingType ?? "STANDARD"}
          priceRangeMin={data?.priceRangeMin ?? undefined}
          priceRangeMax={data?.priceRangeMax ?? undefined}
          formattedPrice={formattedPrice}
          hasSets={data?.hasSets}
          isReservation={!!reservation}
          showHeart={shouldShowHeart}
          listingId={String(data?.id || "")}
          currentUser={currentUser}
          onEdit={!!onEdit}
          allowScale={allowScale}
          reservationLifecycleStatus={reservation?.status}
          totalPrice={reservation?.totalPrice}
          priority={priority}
          showListingBadge={showListingBadge}
          distanceLabel={distanceLabel}
          ratingValue={showRating ? ratingValue : undefined}
          reviewCount={data?.reviewCount}
          swipePhotos={swipePhotos}
        />

        <ListingCardContent
          displayTitle={displayTitle}
          cardHref={cardHref}
          locationLabel={locationLabel}
          distanceLabel={distanceLabel}
          locality={data?.locality}
          carpetArea={data?.carpetArea ?? undefined}
          maximumPax={data?.maximumPax ?? undefined}
          lightsIncluded={Boolean(data?.lightsIncluded)}
          reservationDate={reservationDate}
          reservationTime={reservationTime}
        />

        {!hideActions && (
          <ListingCardActions
            id={String(data?.id || "")}
            reservation={reservation}
            onEdit={onEdit}
            onApprove={onApprove}
            onChat={onChat}
            onDelete={onDelete}
            onCancelBooking={onCancelBooking}
            onReject={onReject}
            onCheckIn={onCheckIn}
            onComplete={onComplete}
            onNoShow={onNoShow}
            onExtend={onExtend}
            onAddCharge={onAddCharge}
            onShowInfo={onShowInfo}
            actionId={actionId}
            disabled={disabled}
            actionLabel={actionLabel}
            isHost={isHost}
          />
        )}
      </Surface>
    </div>
  );
};

export default React.memo(ListingCard);
