"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useCallback, useMemo, useRef } from "react";
import type { IconType } from "react-icons";

import AccessDetails from "@/components/listing/AccessDetails";
import AddonsList from "@/components/listing/AddonList";
import EquipmentSection from "@/components/listing/EquipmentSection";
import HostSummary from "@/components/listing/HostSummary";
import HostTerms from "@/components/listing/HostTerms";
import ListingCategory from "@/components/listing/ListingCategory";
import ListingDescription from "@/components/listing/ListingDescription";
import ListingFacts from "@/components/listing/ListingFacts";
import ListingReviews from "@/components/listing/ListingReviews";
import Offers from "@/components/listing/Offers";
import PackageList from "@/components/listing/PackageList";
import PackageSuggestion from "@/components/listing/PackageSuggestion";
import SetSelector from "@/components/listing/SetSelector";
import Button from "@/components/ui/Button";
import Divider from "@/components/ui/Divider";
import Heading from "@/components/ui/Heading";
import Skeleton from "@/components/ui/Skeleton";
import { CANCELLATION_POLICY_SUMMARY } from "@/constants/cancellation";
import useCities from "@/hooks/useCities";
import { isLatLng } from "@/lib/geo";
import type { EquipmentItem, EquipmentPolicy, ListingAccess } from "@/lib/listing/equipment";
import type { WholeStudioSuggestion } from "@/lib/pricing";
import { getPlainTextFromHTML, isRichTextEmpty } from "@/lib/richText";
import type { Addon } from "@/types/addon";
import type { SafeAmenity } from "@/types/amenity";
import type { FullListing } from "@/types/listing";
import type { Package } from "@/types/package";
import type { PublicReview } from "@/types/review";

const Map = dynamic(() => import("@/components/map/Map"), {
  ssr: false,
  loading: () => <Skeleton className="h-90 w-full" />,
});

type Props = {
  header: ReactNode;
  category?: { icon: IconType; label: string; description: string };
  listing: FullListing;
  definedAmenities: SafeAmenity[];
  reviews: PublicReview[];
  isSignedIn: boolean;
  onAddonChange: (addons: Addon[]) => void;
  onPackageSelect: (pkg: Package | null) => void;

  selectedSetIds: string[];
  onSetToggle: (setId: string) => void;
  wholeStudioSuggestion: WholeStudioSuggestion | null;
  onUsePackage: (pkg: Package) => void;
  availableSetIds: string[];
  setPricingType?: "FIXED" | "HOURLY" | null;
  setHours: number;
  includedSetId: string | null;
  selectedPackage: Package | null;
  isSetSelectionDisabled: boolean;

  processedDescription?: string | null;
  processedTerms?: string | null;
  descriptionShouldTruncate?: boolean;

  equipment: { policy: EquipmentPolicy | null; items: EquipmentItem[] } | null;
  access: ListingAccess | null;
  equipmentNote: string | null;
  equipmentDisabled: boolean;
};

function ListingInfo({
  header,
  category,
  listing,
  definedAmenities,
  reviews,
  isSignedIn,
  onAddonChange,
  onPackageSelect,
  selectedSetIds,
  onSetToggle,
  wholeStudioSuggestion,
  onUsePackage,
  availableSetIds,
  setPricingType = null,
  setHours,
  includedSetId,
  selectedPackage,
  isSetSelectionDisabled,
  processedDescription,
  processedTerms,
  descriptionShouldTruncate,
  equipment,
  access,
  equipmentNote,
  equipmentDisabled,
}: Props) {
  const { getByValue } = useCities();
  const mapCenter = useMemo((): number[] | undefined => {
    const location = listing.actualLocation;
    const exact = [location?.lat, location?.lng];
    return [location?.latlng, exact, getByValue(listing.locationValue)?.latlng].find(isLatLng);
  }, [listing.actualLocation, listing.locationValue, getByValue]);

  const equipmentSelection = useRef<Addon[]>([]);
  const addonSelection = useRef<Addon[]>([]);
  const relayEquipment = useCallback((selected: Addon[]) => {
    equipmentSelection.current = selected;
    onAddonChange([...selected, ...addonSelection.current]);
  }, [onAddonChange]);
  const relayAddons = useCallback((selected: Addon[]) => {
    addonSelection.current = selected;
    onAddonChange([...equipmentSelection.current, ...selected]);
  }, [onAddonChange]);

  const listingAddons = useMemo(() => {
    const list = Array.isArray(listing.addons) ? listing.addons : [];
    if (!equipment) return list;
    const migrated = new Set(equipment.items.map((item) => item.legacyAddonId || item.id).filter(Boolean));
    return list.filter((addon) => !(addon.id && migrated.has(addon.id)));
  }, [listing.addons, equipment]);

  const packages = Array.isArray(listing.packages) ? listing.packages : [];
  const hasPackages = packages.length > 0;
  const packagesRef = useRef<HTMLElement>(null);
  const scrollToPackages = useCallback(() => {
    packagesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const shouldTruncate = useMemo(
    () => descriptionShouldTruncate ?? getPlainTextFromHTML(listing.description, 0).length > 250,
    [listing.description, descriptionShouldTruncate]
  );
  const amenityIds = listing.amenities ?? [];

  return (
    <div className="col-span-1 md:col-span-7 lg:col-span-7 xl:col-span-8 flex flex-col gap-8">
      {header}
      <HostSummary user={listing.user} rating={listing.avgReviewRating} />

      <Divider />

      {category && (
        <ListingCategory
          icon={category.icon}
          label={category.label}
          description={category.description}
        />
      )}

      <ListingDescription html={processedDescription || listing.description || ""} shouldTruncate={shouldTruncate} />

      <Divider />

      {listing.hasSets && listing.sets && listing.sets.length > 0 && (
        <>
          <SetSelector
            sets={listing.sets}
            selectedSetIds={selectedSetIds}
            onSetToggle={onSetToggle}
            onBookEntireStudio={hasPackages && !wholeStudioSuggestion ? scrollToPackages : undefined}
            includedSetId={includedSetId}
            pricingType={setPricingType}
            hours={setHours}
            disabled={isSetSelectionDisabled}
            selectedPackage={selectedPackage}
            availableSetIds={availableSetIds}
          />
          {wholeStudioSuggestion && (
            <PackageSuggestion
              suggestion={wholeStudioSuggestion}
              onUsePackage={onUsePackage}
              onBrowsePackages={scrollToPackages}
            />
          )}
          <Divider />
        </>
      )}

      {(amenityIds.length > 0 || (listing.otherAmenities?.length ?? 0) > 0) && (
        <>
          <Offers
            amenities={amenityIds}
            definedAmenities={definedAmenities}
            customAmenities={listing.otherAmenities ?? []}
          />
          <Divider />
        </>
      )}

      {equipment ? (
        <>
          <EquipmentSection
            policy={equipment.policy}
            items={equipment.items}
            studioName={listing.title}
            note={equipmentNote}
            onAddonsChange={relayEquipment}
            disabled={equipmentDisabled}
          />
          <Divider />
        </>
      ) : null}

      {listingAddons.length > 0 && (
        <>
          <AddonsList addons={listingAddons} onChange={relayAddons} />
          <Divider />
        </>
      )}

      {hasPackages && (
        <>
          <section ref={packagesRef} className="scroll-mt-28">
            <PackageList
              packages={packages}
              onSelect={onPackageSelect}
              selectedPackageId={selectedPackage?.id}
              hasSets={listing.hasSets}
              equipmentItems={equipment?.items}
              equipmentPolicy={equipment?.policy ?? null}
            />
          </section>
          <Divider />
        </>
      )}

      <div className="flex flex-col gap-4">
        <Heading as="h2" title="Where you'll be" variant="h5" />
        <Map center={mapCenter} area />
        {access && <AccessDetails access={access} />}
      </div>

      <Divider />

      <ListingFacts listing={listing} />

      <Divider />

      <ListingReviews
        listingId={listing.id}
        initialReviews={reviews}
        reviewCount={listing.reviewCount ?? 0}
        isSignedIn={isSignedIn}
      />

      {!isRichTextEmpty(listing.customTerms) && (
        <>
          <HostTerms html={processedTerms || listing.customTerms || ""} />
          <Divider />
        </>
      )}

      <div className="flex flex-col gap-4">
        <Heading as="h2" title="Cancellation policy" variant="h5" />
        <p>{CANCELLATION_POLICY_SUMMARY}</p>
        <Button variant="link" size="sm" href="/cancellation" label="Know more about cancellation policy" />

      </div>
    </div>
  );
}

export default ListingInfo;
