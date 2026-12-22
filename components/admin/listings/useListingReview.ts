import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { type AdminListingReview, getAdminListingReviewDetail } from "@/app/actions/listingActions";

export function useListingReview() {
    const [listing, setListing] = useState<AdminListingReview | null>(null);
    const [requestedId, setRequestedId] = useState<string | null>(null);
    const latestRequest = useRef<string | null>(null);
    const [isLoading, startLoading] = useTransition();

    const closeReview = () => {
        latestRequest.current = null;
        setListing(null);
        setRequestedId(null);
    };

    const openReview = (listingId: string) => {
        latestRequest.current = listingId;
        setRequestedId(listingId);
        startLoading(async () => {
            const detail = await getAdminListingReviewDetail(listingId).catch(() => null);
            if (latestRequest.current !== listingId) return;
            if (!detail) {
                toast.error("Listing review details are unavailable");
                closeReview();
                return;
            }
            setListing(detail);
        });
    };

    return { listing, isOpening: Boolean(requestedId) && !listing, isLoading, openReview, closeReview };
}
