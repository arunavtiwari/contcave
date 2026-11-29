"use client";

import { loadFavoritesPageAction } from "@/app/actions/dashboardListActions";
import ListingCard from "@/components/listing/ListingCard";
import InfiniteListFooter from "@/components/ui/InfiniteListFooter";
import { useInfiniteList } from "@/hooks/useInfiniteList";
import { type ListPage, pageLoader } from "@/lib/infiniteList";
import type { FullListing } from "@/types/listing";
import { SafeUser } from "@/types/user";

type Props = {
  firstPage: ListPage<FullListing>;
  currentUser?: SafeUser | null;
};

const loadFavoritesPage = pageLoader(loadFavoritesPageAction);

function FavoritesClient({ firstPage, currentUser }: Props) {
  const favorites = useInfiniteList({ initial: firstPage, loadPage: loadFavoritesPage, followInitial: true });

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
        {favorites.list.items.map((listing) => (
          <ListingCard
            currentUser={currentUser}
            key={listing.id}
            data={listing}
            allowScale={false}
          />
        ))}
      </div>
      <InfiniteListFooter sentinelRef={favorites.sentinelRef} status={favorites.status} onRetry={favorites.retry} noun="saved spaces" />
    </>
  );
}

export default FavoritesClient;
