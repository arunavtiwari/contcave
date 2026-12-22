import { useState, useTransition } from "react";
import { toast } from "sonner";

import { approveListingAction, rejectListingAction } from "@/app/actions/listingActions";
import Modal from "@/components/modals/Modal";
import Textarea from "@/components/ui/Textarea";

export type ListingDecision = "approve" | "reject";

type Props = {
    listing: { id: string; title: string };
    decision: ListingDecision;
    onClose: () => void;
    onDecided: () => void;
};

export default function ListingDecisionModal({ listing, decision, onClose, onDecided }: Props) {
    const [rejectReason, setRejectReason] = useState("");
    const [isPending, startTransition] = useTransition();
    const isApproval = decision === "approve";
    const actionLabel = isApproval ? "Approve listing" : "Reject listing";

    const dismiss = () => {
        if (!isPending) onClose();
    };

    const submit = () => {
        const reason = rejectReason.trim();
        if (!isApproval && reason.length < 10) {
            toast.error("Please enter at least 10 characters for the rejection reason.");
            return;
        }

        startTransition(async () => {
            const result = isApproval
                ? await approveListingAction({ listingId: listing.id })
                : await rejectListingAction({ listingId: listing.id, reason });

            if (!result.success) {
                toast.error(result.error || "Failed to update listing");
                return;
            }
            toast.success(isApproval ? "Listing approved" : "Listing rejected");
            onDecided();
        });
    };

    return (
        <Modal
            isOpen
            onCloseAction={dismiss}
            onSubmitAction={submit}
            title={actionLabel}
            actionLabel={actionLabel}
            primaryActionVariant={isApproval ? "default" : "destructive"}
            secondaryActionLabel="Cancel"
            secondaryActionAction={dismiss}
            nestedModal
            disabled={isPending}
            isLoading={isPending}
            customWidth="max-w-lg"
            body={
                <div className="space-y-4" data-testid="admin-listing-confirm-modal">
                    <p className="text-sm leading-6 text-muted-foreground">
                        Are you sure you want to {decision} <span className="font-semibold text-foreground">{listing.title}</span>?
                    </p>
                    {!isApproval && (
                        <div>
                            <Textarea
                                id="listing-rejection-reason"
                                label="Rejection reason"
                                value={rejectReason}
                                onChange={(event) => setRejectReason(event.target.value)}
                                minLength={10}
                                maxLength={500}
                                rows={5}
                                className="resize-none"
                                placeholder="Explain what needs to be corrected before this listing can be approved."
                                disabled={isPending}
                            />
                            <div className="mt-1 text-right text-xs text-muted-foreground">{rejectReason.trim().length}/500</div>
                        </div>
                    )}
                </div>
            }
        />
    );
}
