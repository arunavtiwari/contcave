"use client";

import { useState } from "react";

import Modal from "@/components/modals/Modal";
import Avatar from "@/components/ui/Avatar";
import Heading from "@/components/ui/Heading";
import StarRating from "@/components/ui/StarRating";
import type { PublicUser } from "@/types/user";

type Props = { user: PublicUser; rating?: number };

export default function HostSummary({ user, rating }: Props) {
  const [isHostAboutOpen, setIsHostAboutOpen] = useState(false);
  const hostAvatar = user?.profileImage || user?.image;
  const hostLanguages = user?.languages?.filter(Boolean) ?? [];
  const hasHostAbout = Boolean(user?.title?.trim() || user?.description?.trim() || hostLanguages.length);

  return (
    <>
      <div className="flex gap-2 justify-between items-start">
        <div className="flex flex-row items-center gap-3">
          <button
            type="button"
            onClick={() => hasHostAbout && setIsHostAboutOpen(true)}
            disabled={!hasHostAbout}
            aria-label={hasHostAbout ? `About ${user?.name ?? "the host"}` : undefined}
            className={hasHostAbout
              ? "rounded-full border-2 border-foreground/70 p-0.5 transition hover:border-foreground focus-visible:outline-none focus-visible:border-foreground cursor-pointer"
              : "rounded-full cursor-default"}
          >
            <Avatar src={hostAvatar} size={40} />
          </button>
          <Heading
            as="h2"
            variant="h6"
            className="text-sm!"
            title={<><span className="mb-0.5 block font-sans text-xs font-normal text-muted-foreground">Hosted by</span>{user?.name}</>}
          />
        </div>
        {rating !== undefined && rating > 0 && (
          <StarRating
            rating={rating}
            size={20}
            showText
          />
        )}
      </div>

      {hasHostAbout && (
        <Modal
          isOpen={isHostAboutOpen}
          onCloseAction={() => setIsHostAboutOpen(false)}
          title="About the host"
          customWidth="md:w-4/6 lg:w-3/6 xl:w-2/6"
          body={
            <div className="flex flex-col items-center gap-4 text-center">
              <Avatar src={hostAvatar} size={88} />
              <div className="flex flex-col gap-1">
                <p className="text-lg font-semibold text-foreground">{user?.name}</p>
                {user?.title?.trim() && <p className="text-sm text-muted-foreground">{user.title}</p>}
              </div>
              {user?.description?.trim() && (
                <p className="text-sm leading-relaxed text-foreground/80 whitespace-pre-line">{user.description}</p>
              )}
              {hostLanguages.length > 0 && (
                <p className="text-sm text-muted-foreground">Speaks {hostLanguages.join(", ")}</p>
              )}
            </div>
          }
        />
      )}
    </>
  );
}
