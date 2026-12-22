"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import createReview from "@/app/actions/createReview";
import getReviews from "@/app/actions/getReviews";
import { checkBookingAction } from "@/app/actions/reservationActions";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import Divider from "@/components/ui/Divider";
import Heading from "@/components/ui/Heading";
import Pill from "@/components/ui/Pill";
import StarRating from "@/components/ui/StarRating";
import Textarea from "@/components/ui/Textarea";
import { formatISTDate } from "@/lib/utils";
import type { PublicReview } from "@/types/review";

type Props = {
  listingId: string;
  initialReviews: PublicReview[];
  reviewCount: number;
  isSignedIn: boolean;
};

const EMPTY_REVIEW = { rating: 5, comment: "" };

export default function ListingReviews({ listingId, initialReviews, reviewCount, isSignedIn }: Props) {
  const [reviews, setReviews] = useState(initialReviews);
  const [reviewableReservationId, setReviewableReservationId] = useState<string | null>(null);
  const [review, setReview] = useState(EMPTY_REVIEW);
  const [isReviewSubmitting, setIsReviewSubmitting] = useState(false);
  const canReview = reviewableReservationId !== null;
  const ratingCount = Math.max(reviewCount, reviews.length);

  useEffect(() => {
    if (!isSignedIn) return;
    let cancelled = false;
    checkBookingAction({ listingId })
      .then(({ data }) => {
        if (!cancelled) setReviewableReservationId(data?.canReview ? data.id : null);
      })
      .catch((error: unknown) => console.error("[ListingReviews] Error checking booking:", error));
    return () => {
      cancelled = true;
    };
  }, [listingId, isSignedIn]);

  const handleReviewSubmit = async () => {
    if (isReviewSubmitting || !reviewableReservationId) return;
    setIsReviewSubmitting(true);
    try {
      const result = await createReview({
        listingId,
        reservationId: reviewableReservationId,
        rating: review.rating,
        comment: review.comment,
      });
      if (!result.success) {
        throw new Error(result.error || "Failed to submit review");
      }
      const latest = await getReviews(listingId);
      if (latest.length > 0) setReviews(latest);
      setReview(EMPTY_REVIEW);
      setReviewableReservationId(null);
    } catch (error) {
      console.error("[ListingReviews] Error submitting review:", error);
      toast.error(error instanceof Error ? error.message : "Failed to submit review");
    } finally {
      setIsReviewSubmitting(false);
    }
  };

  if (reviews.length === 0 && !canReview) return null;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center justify-between">
        <Heading as="h2" title="Reviews" variant="h5" />
        <div className="text-lg font-semibold flex items-center gap-1.5">
          <span className="text-2xl">{ratingCount}</span>
          <span className="text-muted-foreground text-sm font-medium">{ratingCount === 1 ? "Rating" : "Ratings"}</span>
        </div>
      </div>

      {reviews.length > 0 && (
        <>
          <div className="flex flex-col relative gap-4 pb-4">
            {reviews.map((rv) => (
              <div className="flex items-center p-5  rounded-2xl border" key={rv.id}>
                <div className="h-fit">
                  <Avatar src={rv.user?.image} size={45} />
                </div>
                <div className="pl-4 flex flex-col w-full gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-base font-bold">{rv.user?.name || rv.guestName || "Guest"}</div>
                    {rv.source === "WHATSAPP" && (
                      <Pill label="Shared via WhatsApp" size="xs" variant="neutral" />
                    )}
                  </div>
                  {rv.rating != null && <StarRating rating={rv.rating} size={13} />}
                  <div>
                    <p>{rv.comment}</p>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {formatISTDate(rv.createdAt, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <Divider />
        </>
      )}

      {canReview && (
        <>
          <div className="flex flex-col gap-4">
            <Heading as="h3" title="Submit your review" variant="h5" className="capitalize" />
            <div className="relative">
              <div id="review-comment-label" className="text-sm font-bold mb-2">Write your message</div>
              <div className="flex w-full bg-background border border-border items-end px-2 py-2 rounded-xl">
                <Textarea
                  id="review-comment"
                  aria-labelledby="review-comment-label"
                  value={review.comment}
                  onChange={(e) => setReview({ ...review, comment: e.target.value })}
                  className="min-h-30 border-0 focus:ring-0 p-0"
                  placeholder="Write your message"
                />
                <div className="w-4 h-4">
                  <Image src="/assets/edit.svg" height={18} width={18} className="w-full h-full object-contain" alt="Edit review" />
                </div>
              </div>
            </div>
            <div className="flex gap-2 items-center">
              <span className="font-semibold">Rate</span>
              <StarRating
                interactive
                rating={review.rating}
                onRate={(v) => setReview({ ...review, rating: v })}
                size={24}
                inactiveColor="text-muted-foreground"
              />
            </div>
            <Button rounded size="md" onClick={handleReviewSubmit} disabled={isReviewSubmitting} data-testid="review-submit-button" label="Submit" />
          </div>
          <Divider />
        </>
      )}
    </div>
  );
}
