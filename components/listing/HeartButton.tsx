"use client";

import LiquidHeart from "@/components/ui/LiquidHeart";
import useFavorite from "@/hooks/useFavorite";
import { useToggleMotion } from "@/hooks/useToggleMotion";
import { SafeUser } from "@/types/user";

type Props = {
  listingId: string;
  currentUser?: SafeUser | null;
};

function HeartButton({ listingId, currentUser }: Props) {
  const { hasFavorite, toggleFavorite } = useFavorite({
    listingId,
    currentUser,
  });
  const { moving, markPressed } = useToggleMotion(hasFavorite);

  return (
    <button
      type="button"
      aria-label={hasFavorite ? "Remove from saved" : "Save"}
      aria-pressed={hasFavorite}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        markPressed();
        toggleFavorite();
      }}
      className="relative -m-2.5 flex size-11 cursor-pointer items-center justify-center rounded-full border border-transparent outline-none transition hover:opacity-80 focus-visible:border-white"
      data-testid="heart-button"
    >
      <LiquidHeart filled={hasFavorite} moving={moving} className="size-6.5" />
    </button>
  );
}

export default HeartButton;
