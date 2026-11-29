"use client";

import { useEffect } from "react";

import ListingCard from "@/components/listing/ListingCard";
import NoNearbyStudiosBanner from "@/components/listing/NoNearbyStudiosBanner";
import { useFeedSummary } from "@/hooks/useFeedSummary";
import { type BrowseSort, DEFAULT_BROWSE_SORT } from "@/lib/listing/browseSort";
import { FEED_PRIORITY_CARDS } from "@/lib/listing/feedPages";
import type { StudioFeedPage } from "@/types/listing";
import type { SafeUser } from "@/types/user";

type Props = {
  page: StudioFeedPage;
  currentUser?: SafeUser | null;
  nearLabel?: string;
  order?: BrowseSort;
};

function ListingFeed({ page, currentUser, nearLabel, order = DEFAULT_BROWSE_SORT }: Props) {
  const { setFeedSummary } = useFeedSummary();

  useEffect(() => {
    setFeedSummary({ nearLabel: nearLabel ?? null, total: page.total });
  }, [nearLabel, page.total, setFeedSummary]);

  return (
    <div className="space-y-8">
      <NoNearbyStudiosBanner nearest={page.nearest} />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8 overflow-x-hidden">
        {page.items.map((item, index) => (
          <div key={item.id} data-feed-id={item.id}>
            <ListingCard
              data={item}
              currentUser={currentUser}
              priority={index < FEED_PRIORITY_CARDS}
              showListingBadge
              showDistance={order === "distance"}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export default ListingFeed;
