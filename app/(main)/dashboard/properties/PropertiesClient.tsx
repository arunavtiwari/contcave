"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { toast } from "sonner";

import { loadPropertiesPageAction } from "@/app/actions/dashboardListActions";
import { deleteListingAction, updateListingAction } from "@/app/actions/listingActions";
import DraftListingCard from "@/components/listing/DraftListingCard";
import ListingCard from "@/components/listing/ListingCard";
import Modal from "@/components/modals/Modal";
import InfiniteListFooter from "@/components/ui/InfiniteListFooter";
import { useInfiniteList } from "@/hooks/useInfiniteList";
import { type ListPage, pageLoader } from "@/lib/infiniteList";
import type { FullListing } from "@/types/listing";
import type { ListingDraftSummary } from "@/types/listingDraft";
import { SafeUser } from "@/types/user";

type Props = {
  firstPage: ListPage<FullListing>;
  draft: ListingDraftSummary | null;
  currentUser?: SafeUser | null;
};

const loadPropertiesPage = pageLoader(loadPropertiesPageAction);

function PropertiesClient({ firstPage, draft, currentUser }: Props) {
  const router = useRouter();
  const properties = useInfiniteList({ initial: firstPage, loadPage: loadPropertiesPage, followInitial: true });
  const [isPending, startTransition] = useTransition();
  const [deletingId, setDeletingId] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedId, setSelectedId] = useState("");

  const onEdit = useCallback(
    (_id: string) => {
      startTransition(async () => {
        const res = await updateListingAction({ id: _id }); // Basic update triggers revalidation
        if (res.success) {
          toast.success("Listing updated");
          router.refresh();
        } else {
          toast.error(res.error || "Failed to update listing");
        }
      });
    },
    [router]
  );

  const onDelete = useCallback((id: string) => {
    setSelectedId(id);
    setIsModalOpen(true);
  }, []);

  const handleConfirmDelete = useCallback(() => {
    if (!selectedId) return;

    setDeletingId(selectedId);
    setIsModalOpen(false);

    startTransition(async () => {
      const res = await deleteListingAction({ listingId: selectedId });
      if (res.success) {
        toast.success("Listing archived");
        router.refresh();
      } else {
        toast.error(res.error || "Failed to archive listing");
      }
      setDeletingId("");
      setSelectedId("");
    });
  }, [selectedId, router]);

  const onChat = useCallback(
    (id: string) => {
      router.push(`/dashboard/chat/${id}`)
    },
    [router]
  );

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8 max-md:gap-6">
        {draft && <DraftListingCard draft={draft} />}
        {properties.list.items.map((listing) => (
          <ListingCard
            key={listing.id}
            data={listing}
            actionId={listing.id}
            onDelete={onDelete}
            onEdit={onEdit}
            onChat={onChat}
            disabled={deletingId === listing.id}
            actionLabel="Archive property"
            currentUser={currentUser}
            allowScale={false}
            showListingBadge={true}
          />
        ))}
      </div>
      <InfiniteListFooter sentinelRef={properties.sentinelRef} status={properties.status} onRetry={properties.retry} noun="properties" />

      <Modal
        isOpen={isModalOpen}
        onCloseAction={() => setIsModalOpen(false)}
        onSubmitAction={handleConfirmDelete}
        title="Archive property"
        actionLabel="Archive"
        secondaryActionAction={() => setIsModalOpen(false)}
        secondaryActionLabel="Cancel"
        disabled={isPending}
        body={
          <div className="p-4">
            <p className="text-center text-neutral-600">
              Archive this property? It will stop accepting bookings and disappear from your active properties, while booking and payment records remain intact.
            </p>
          </div>
        }
      />
    </>
  );
}

export default PropertiesClient;
