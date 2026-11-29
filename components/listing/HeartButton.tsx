"use client";

import { AiFillHeart, AiOutlineHeart } from "react-icons/ai";

import useFavorite from "@/hooks/useFavorite";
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

  return (
    <button
      type="button"
      aria-label={hasFavorite ? "Remove from saved" : "Save"}
      aria-pressed={hasFavorite}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        toggleFavorite();
      }}
      className="relative -m-2.5 flex size-11 cursor-pointer items-center justify-center rounded-full border border-transparent outline-none transition hover:opacity-80 focus-visible:border-white"
      data-testid="heart-button"
    >
      <AiOutlineHeart size={28} aria-hidden="true" className="absolute fill-white" />
      <AiFillHeart size={24} aria-hidden="true" className={hasFavorite ? "relative fill-rose-500" : "relative fill-neutral-500/70"} />
    </button>
  );
}

export default HeartButton;
