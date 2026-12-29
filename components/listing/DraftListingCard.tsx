import { TbPhoto } from "react-icons/tb";

import ListingCardContent from "@/components/listing/ListingCardContent";
import { CARD_IMAGE_SIZES } from "@/components/listing/ListingCardMedia";
import Button from "@/components/ui/Button";
import Pill from "@/components/ui/Pill";
import StoredImage from "@/components/ui/StoredImage";
import useCities from "@/hooks/useCities";
import useUIStore from "@/hooks/useUIStore";
import { getDisplayTitle, getLocationLabel } from "@/lib/utils/listing-client";
import type { ListingDraftSummary } from "@/types/listingDraft";

export default function DraftListingCard({ draft }: { draft: ListingDraftSummary }) {
  const openForm = useUIStore((state) => state.onOpen);
  const { getByValue } = useCities();
  const displayTitle = getDisplayTitle(draft);

  return (
    <div className="relative flex flex-col" data-testid="draft-listing">
      <div className="relative isolate mb-3 flex aspect-4/3 items-center justify-center overflow-hidden rounded-2xl border border-foreground/5 bg-muted/40">
        {draft.cover ? (
          <StoredImage fill src={draft.cover} alt={displayTitle} sizes={CARD_IMAGE_SIZES} className="object-cover" />
        ) : (
          <TbPhoto size={32} aria-hidden="true" className="text-muted-foreground" />
        )}
        <Pill
          label="Draft"
          variant="warning"
          size="xs"
          className="absolute left-3 top-3 z-20 border border-warning/30 bg-background/80 text-[11px] font-semibold tracking-normal backdrop-blur-md"
        />
      </div>
      <ListingCardContent displayTitle={displayTitle} cardHref={null} locationLabel={getLocationLabel(draft, getByValue)} />
      <Button
        outline
        label="Continue listing"
        onClick={() => openForm("rent")}
        className="static mt-auto active:transform-none! after:absolute after:inset-0 after:z-30 after:content-['']"
      />
    </div>
  );
}
