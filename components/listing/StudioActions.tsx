"use client";

import { useState } from "react";
import { FiShare } from "react-icons/fi";

import HeartButton from "@/components/listing/HeartButton";
import ShareModal from "@/components/modals/ShareModal";
import Button from "@/components/ui/Button";
import MediaButton from "@/components/ui/MediaButton";
import { usePublicSiteUrl } from "@/hooks/usePublicSiteUrl";
import type { SafeUser } from "@/types/user";

type Props = {
  id: string;
  title: string;
  location: string;
  path: string;
  image?: string;
  currentUser?: SafeUser | null;
  variant: "inline" | "overlay";
};

export default function StudioActions({ id, title, location, path, image, currentUser, variant }: Props) {
  const [sharing, setSharing] = useState(false);
  const siteUrl = usePublicSiteUrl();

  return (
    <>
      {variant === "overlay" ? (
        <div className="flex items-center gap-2">
          <MediaButton icon={FiShare} tone="light" size="md" aria-label="Share" onClick={() => setSharing(true)} />
          <span className="flex size-10 items-center justify-center rounded-full border border-border bg-background/90 backdrop-blur-sm">
            <HeartButton listingId={id} currentUser={currentUser} />
          </span>
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-1">
          <Button label="Share" icon={FiShare} variant="ghost" fit onClick={() => setSharing(true)} />
          <HeartButton listingId={id} currentUser={currentUser} />
        </div>
      )}
      <ShareModal
        isOpen={sharing}
        onClose={() => setSharing(false)}
        url={siteUrl(path)}
        title={title}
        location={location}
        image={image}
      />
    </>
  );
}
