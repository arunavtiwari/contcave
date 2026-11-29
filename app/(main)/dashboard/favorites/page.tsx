import type { Metadata } from "next";
import { Suspense } from "react";

import FavoritesClient from "@/app/(main)/dashboard/favorites/FavoritesClient";
import getCurrentUser from "@/app/actions/getCurrentUser";
import ListingGridSkeleton from "@/components/listing/ListingGridSkeleton";
import EmptyState from "@/components/ui/EmptyState";
import { getFavoritesPage } from "@/lib/dashboard/lists";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Saved Spaces",
  description: "Quickly access the studios and listings you've marked as favourites on ContCave.",
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
};

import Heading from "@/components/ui/Heading";

const FavoritePage = () => {
  return (
    <div className="space-y-8">
      <Heading title="Favorites" subtitle="List of places you favorited!" />
      <Suspense fallback={<ListingGridSkeleton hideActions />}>
        <FavoriteContent />
      </Suspense>
    </div>
  );
};

async function FavoriteContent() {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    return <EmptyState title="Unauthorized" subtitle="Please login" />;
  }

  const firstPage = await getFavoritesPage(currentUser.favoriteIds);

  if (firstPage.items.length === 0) {
    return (
      <EmptyState
        title="No favorites found"
        subtitle="Looks like you have no favorite listings."
      />
    );
  }

  return <FavoritesClient firstPage={firstPage} currentUser={currentUser} />;
}

export default FavoritePage;
