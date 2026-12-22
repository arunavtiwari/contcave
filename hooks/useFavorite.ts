import { useRouter } from "next/navigation";
import { useCallback, useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { toggleFavoriteAction } from "@/app/actions/favoriteActions";
import { trackAddToWishlist } from "@/lib/analytics/tracking";
import { SafeUser } from "@/types/user";

import useUIStore from "./useUIStore";

type Props = {
  listingId: string;
  currentUser?: SafeUser | null;
};

function useFavorite({ listingId, currentUser }: Props) {
  const router = useRouter();
  const onOpen = useUIStore((state) => state.onOpen);
  const [isPending, startTransition] = useTransition();

  const serverFavorite = Boolean(currentUser?.favoriteIds?.includes(listingId));
  const [optimisticFavorite, setOptimisticFavorite] = useOptimistic(serverFavorite);

  const toggleFavorite = useCallback(() => {
    if (!currentUser) {
      onOpen("login");
      return;
    }
    if (isPending) return;

    startTransition(async () => {
      setOptimisticFavorite(!serverFavorite);
      try {
        const response = await toggleFavoriteAction({ listingId });

        if (!response.success) {
          toast.error(response.error || "Failed to update favorites", {
            id: "Favorites_Error"
          });
          return;
        }

        if (response.data?.isFavorite) trackAddToWishlist(listingId);
        startTransition(() => router.refresh());
        toast.success(
          response.data?.isFavorite ? "Added to favourites" : "Removed from favourites",
          { id: "Favorites" }
        );
      } catch (error: unknown) {
        console.error("[useFavorite] Toggle failed:", error);
        toast.error("Something Went Wrong", {
          id: "Favorites_Error_Unknown"
        });
      }
    });
  }, [currentUser, isPending, listingId, onOpen, router, serverFavorite, setOptimisticFavorite]);

  return {
    hasFavorite: optimisticFavorite,
    toggleFavorite,
  };
}

export default useFavorite;
