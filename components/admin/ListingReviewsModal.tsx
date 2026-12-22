"use client";

import { useEffect, useState } from "react";
import { FiTrash2 } from "react-icons/fi";
import { IoLogoWhatsapp } from "react-icons/io";
import { toast } from "sonner";

import getReviews from "@/app/actions/getReviews";
import { addWhatsAppReviewAction, deleteReviewAction } from "@/app/actions/reviewActions";
import Modal from "@/components/modals/Modal";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Pill from "@/components/ui/Pill";
import Skeleton from "@/components/ui/Skeleton";
import StarRating from "@/components/ui/StarRating";
import Textarea from "@/components/ui/Textarea";
import { formatShortDate } from "@/lib/utils";

interface ReviewRow {
    id: string;
    comment: string;
    rating: number | null;
    createdAt: string | Date;
    source?: "PLATFORM" | "WHATSAPP" | null;
    guestName?: string | null;
    user: { name: string | null; image: string | null } | null;
}

const EMPTY_FORM = { guestName: "", guestRole: "", rating: 5, comment: "" };

export default function ListingReviewsModal({
    listing,
    onClose,
}: {
    listing: { id: string; title: string };
    onClose: () => void;
}) {
    const [reviews, setReviews] = useState<ReviewRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [form, setForm] = useState(EMPTY_FORM);
    const [submitting, setSubmitting] = useState(false);
    const [toDelete, setToDelete] = useState<ReviewRow | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    useEffect(() => {
        let active = true;
        getReviews(listing.id)
            .then((data) => {
                if (active) setReviews((data as ReviewRow[]) || []);
            })
            .catch(() => {
                if (active) toast.error("Couldn't load reviews");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [listing.id]);

    const refresh = async () => {
        try {
            const data = await getReviews(listing.id);
            setReviews((data as ReviewRow[]) || []);
        } catch {
            toast.error("Couldn't load reviews");
        }
    };

    const handleAdd = async () => {
        if (form.guestName.trim().length < 2) {
            toast.error("Guest name is required");
            return;
        }
        if (form.comment.trim().length < 10) {
            toast.error("Paste a bit more of the message — at least 10 characters");
            return;
        }

        setSubmitting(true);
        const res = await addWhatsAppReviewAction({
            listingId: listing.id,
            guestName: form.guestName,
            guestRole: form.guestRole || undefined,
            rating: form.rating,
            comment: form.comment,
        }).catch(() => null);
        setSubmitting(false);

        if (!res?.success) {
            toast.error(res?.error || "Couldn't add review");
            return;
        }

        toast.success("Review added");
        setForm(EMPTY_FORM);
        await refresh();
    };

    const handleDelete = async () => {
        if (!toDelete) return;
        const reviewId = toDelete.id;
        setIsDeleting(true);
        const res = await deleteReviewAction({ reviewId, listingId: listing.id }).catch(() => null);
        setIsDeleting(false);

        if (!res?.success) {
            toast.error(res?.error || "Couldn't delete review");
            return;
        }
        setReviews((prev) => prev.filter((r) => r.id !== reviewId));
        setToDelete(null);
        toast.success("Review deleted");
    };

    return (
        <>
        <Modal
            isOpen
            onCloseAction={onClose}
            title={`Reviews — ${listing.title}`}
            customWidth="max-w-2xl"
            customHeight="max-h-[88dvh]"
            body={
                <div className="space-y-6" data-testid="admin-listing-reviews-modal">
                    <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
                        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                            <IoLogoWhatsapp className="text-[#25D366]" size={18} />
                            Add a review from WhatsApp
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <Input
                                id="review-guest-name"
                                aria-label="Guest name"
                                value={form.guestName}
                                onChange={(e) => setForm({ ...form, guestName: e.target.value })}
                                placeholder="Guest name"
                            />
                            <Input
                                id="review-guest-role"
                                aria-label="Role and context (optional)"
                                value={form.guestRole}
                                onChange={(e) => setForm({ ...form, guestRole: e.target.value })}
                                placeholder="Role · context (optional)"
                            />
                        </div>
                        <Textarea
                            id="review-comment"
                            aria-label="WhatsApp message"
                            value={form.comment}
                            onChange={(e) => setForm({ ...form, comment: e.target.value })}
                            placeholder="Paste the WhatsApp message"
                            rows={4}
                            className="resize-none"
                        />
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-muted-foreground">Rating</span>
                                <StarRating
                                    interactive
                                    rating={form.rating}
                                    onRate={(v) => setForm({ ...form, rating: v })}
                                    size={18}
                                />
                            </div>
                            <Button rounded fit onClick={handleAdd} disabled={submitting} label={submitting ? "Adding…" : "Add review"} />
                        </div>
                    </div>

                    <div className="space-y-3">
                        {loading ? (
                            Array.from({ length: 3 }).map((_, i) => (
                                <div key={i} className="flex items-start gap-3 rounded-xl border border-border p-3">
                                    <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
                                    <div className="min-w-0 flex-1 space-y-2">
                                        <div className="flex items-center gap-2">
                                            <Skeleton className="h-3.5 w-28 rounded" />
                                            <Skeleton className="h-3 w-16 rounded-full" />
                                        </div>
                                        <Skeleton className="h-3 w-full rounded" />
                                        <Skeleton className="h-3 w-4/5 rounded" />
                                        <Skeleton className="h-2.5 w-20 rounded" />
                                    </div>
                                </div>
                            ))
                        ) : reviews.length === 0 ? (
                            <p className="text-sm text-muted-foreground">No reviews yet.</p>
                        ) : (
                            reviews.map((rv) => (
                                <div key={rv.id} className="flex items-start gap-3 rounded-xl border border-border p-3">
                                    <Avatar src={rv.user?.image} size={36} />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-sm font-semibold text-foreground">
                                                {rv.user?.name || rv.guestName || "Guest"}
                                            </span>
                                            {rv.source === "WHATSAPP" && (
                                                <Pill label="via WhatsApp" size="xs" variant="neutral" />
                                            )}
                                            {rv.rating != null && <StarRating rating={rv.rating} size={11} />}
                                        </div>
                                        <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{rv.comment}</p>
                                        <div className="mt-1 text-[11px] text-muted-foreground/70">
                                            {formatShortDate(rv.createdAt)}
                                        </div>
                                    </div>
                                    {rv.source === "WHATSAPP" && (
                                        <Button
                                            variant="ghost"
                                            icon={FiTrash2}
                                            onClick={() => setToDelete(rv)}
                                            aria-label="Delete review"
                                            className="shrink-0 text-muted-foreground hover:text-destructive"
                                        />
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                </div>
            }
        />
        <Modal
            isOpen={toDelete !== null}
            onCloseAction={() => setToDelete(null)}
            onSubmitAction={handleDelete}
            title="Delete review"
            actionLabel="Delete review"
            primaryActionVariant="destructive"
            secondaryActionAction={() => setToDelete(null)}
            secondaryActionLabel="Cancel"
            disabled={isDeleting}
            isLoading={isDeleting}
            customHeight="h-fit"
            body={
                <p className="text-sm text-muted-foreground">
                    {`The review by ${toDelete?.guestName || toDelete?.user?.name || "Guest"} will be removed from ${listing.title} and its rating. This can't be undone.`}
                </p>
            }
        />
        </>
    );
}
