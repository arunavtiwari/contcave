"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconType } from "react-icons";
import { FiChevronDown, FiChevronUp } from "react-icons/fi";
import { toast } from "sonner";

import createReview from "@/app/actions/createReview";
import getAddons from "@/app/actions/getAddons";
import getAmenities from "@/app/actions/getAmenities";
import getReviews from "@/app/actions/getReviews";
import { checkBookingAction } from "@/app/actions/reservationActions";
import AccessDetails from "@/components/listing/AccessDetails";
import AddonsList from "@/components/listing/AddonList";
import EquipmentSection from "@/components/listing/EquipmentSection";
import ListingCategory from "@/components/listing/ListingCategory";
import Offers from "@/components/listing/Offers";
import PackageList from "@/components/listing/PackageList";
import PackageSuggestion from "@/components/listing/PackageSuggestion";
import SetSelector from "@/components/listing/SetSelector";
import Modal from "@/components/modals/Modal";
import Avatar from "@/components/ui/Avatar";
import Divider from "@/components/ui/Divider";
import Heading from "@/components/ui/Heading";
import Pill from "@/components/ui/Pill";
import SafeHtml from "@/components/ui/SafeHtml";
import StarRating from "@/components/ui/StarRating";
import Textarea from "@/components/ui/Textarea";
import TextLink from "@/components/ui/TextLink";
import { CANCELLATION_POLICY_SUMMARY } from "@/constants/cancellation";
import useCities from "@/hooks/useCities";
import { isLatLng } from "@/lib/geo";
import type { EquipmentItem, EquipmentPolicy, ListingAccess } from "@/lib/listing/equipment";
import type { WholeStudioSuggestion } from "@/lib/pricing";
import { getPlainTextFromHTML, isRichTextEmpty } from "@/lib/richText";
import { cn,formatISTDate } from "@/lib/utils";
import { Addon } from "@/types/addon";
import type { SafeAmenity } from "@/types/amenity";
import { FullListing } from "@/types/listing";
import { Package } from "@/types/package";
import { PublicUser } from "@/types/user";

const Map = dynamic(() => import("@/components/map/Map"), { ssr: false });

interface Review {
  id: string;
  comment: string;
  rating: number | null;
  createdAt: string | Date;
  source?: "PLATFORM" | "WHATSAPP" | null;
  guestName?: string | null;
  user: {
    name: string | null;
    image: string | null;
  } | null;
}

type Props = {
  header: React.ReactNode;
  user: PublicUser;
  description: string;
  category:
  | {
    icon: IconType;
    label: string;
    description: string;
  }
  | undefined;
  locationValue: string;
  fullListing: FullListing;
  definedAmenities?: SafeAmenity[];
  initialReviews?: Review[];
  onAddonChange: (addons: Addon[]) => void;
  services: string[];
  onPackageSelect?: (pkg: Package | null) => void;


  selectedSetIds?: string[];
  onSetToggle?: (setId: string) => void;
  wholeStudioSuggestion?: WholeStudioSuggestion | null;
  onUsePackage?: (pkg: Package) => void;
  availableSetIds?: string[];
  setPricingType?: "FIXED" | "HOURLY" | null;
  setHours?: number;
  includedSetId?: string | null;
  selectedPackage?: Package | null;
  isSetSelectionDisabled?: boolean;

  processedDescription?: string | null;
  processedTerms?: string | null;
  descriptionShouldTruncate?: boolean;

  /** Structured equipment visible to this viewer; null keeps the legacy Add-ons block. */
  equipment?: { policy: EquipmentPolicy | null; items: EquipmentItem[] } | null;
  /** Structured access details visible to this viewer; null shows nothing extra. */
  access?: ListingAccess | null;
  equipmentIncludedLabel?: string;
  equipmentNote?: string | null;
  equipmentDisabled?: boolean;
};

function ListingInfo({
  header,
  user,
  description,
  category,
  locationValue,
  fullListing,
  definedAmenities,
  initialReviews,
  onAddonChange,
  onPackageSelect,

  selectedSetIds = [],
  onSetToggle,
  wholeStudioSuggestion = null,
  onUsePackage,
  availableSetIds = [],
  setPricingType = null,
  setHours = 1,
  includedSetId = null,
  selectedPackage = null,
  isSetSelectionDisabled = false,
  processedDescription,
  processedTerms,
  descriptionShouldTruncate,
  equipment = null,
  access = null,
  equipmentIncludedLabel = "Included",
  equipmentNote = null,
  equipmentDisabled = false,
}: Props) {
  const { getByValue } = useCities();
  const coordinates = getByValue(locationValue)?.latlng;

  const getValidCenter = useCallback((): number[] | undefined => {
    const location = fullListing.actualLocation;
    const exact = [location?.lat, location?.lng];
    return [location?.latlng, exact, coordinates].find(isLatLng);
  }, [fullListing.actualLocation, coordinates]);

  // Paid equipment and add-ons are picked in separate blocks; the booking gets both selections.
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

  // Add-ons already migrated into Equipment are shown there, not twice.
  const listingAddons = useMemo(() => {
    const list = Array.isArray(fullListing.addons) ? (fullListing.addons as Addon[]) : [];
    if (!equipment) return list;
    const migrated = new Set(equipment.items.map((item) => item.legacyAddonId || item.id).filter(Boolean));
    return list.filter((addon) => !(addon.id && migrated.has(addon.id)));
  }, [fullListing.addons, equipment]);

  const packages = Array.isArray(fullListing.packages) ? fullListing.packages : [];
  const hasPackages = packages.length > 0;
  const packagesRef = useRef<HTMLElement>(null);
  const scrollToPackages = useCallback(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    packagesRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }, []);

  const [addonList, setAddonList] = useState<Addon[]>([]);
  const [amenityDefs, setAmenityDefs] = useState<SafeAmenity[]>(definedAmenities ?? []);
  const [reviews, setReviews] = useState<Review[]>(initialReviews ?? []);
  const [isHostAboutOpen, setIsHostAboutOpen] = useState(false);
  const hostAvatar = user?.profileImage || user?.image;
  const hostLanguages = user?.languages?.filter(Boolean) ?? [];
  const hasHostAbout = Boolean(user?.title?.trim() || user?.description?.trim() || hostLanguages.length);
  const reviewsPreloaded = initialReviews !== undefined;
  const [canReview, setCanReview] = useState(false);
  const [latestReservationId, setLatestReservationId] = useState("");
  const [review, setReview] = useState({ rating: 5, comment: "" });
  const [isReviewSubmitting, setIsReviewSubmitting] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const toggleExpand = () => setIsExpanded((prev) => !prev);

  const [isTermsModalOpen, setIsTermsModalOpen] = useState(false);
  const termsHtml = processedTerms || fullListing.customTerms || "";

  const shouldTruncate = useMemo(() => {
    if (descriptionShouldTruncate !== undefined) return descriptionShouldTruncate;
    return getPlainTextFromHTML(description, 0).length > 250;
  }, [description, descriptionShouldTruncate]);

  useEffect(() => {
    const fetchData = async () => {
      const list = await getAddons();
      setAddonList(list || []);
      if (reviewsPreloaded) return;
      try {
        const data = await getReviews(fullListing.id);
        setReviews(data || []);
      } catch (error: unknown) {
        if (process.env.NODE_ENV === 'development') {
          console.error('[ListingInfo] Error fetching reviews:', error);
        }
      }
    };
    const checkBookingStatus = async () => {
      try {
        const res = await checkBookingAction({ listingId: fullListing.id });
        const reservation = res.data;
        if (reservation) {
          setCanReview(Boolean(reservation.canReview));
          setLatestReservationId(reservation.id ?? "");
        } else {
          setCanReview(false);
        }
      } catch (error) {
        console.error('[ListingInfo] Error checking booking:', error);
        setCanReview(false);
      }
    };
    fetchData();
    checkBookingStatus();
  }, [fullListing.id, reviewsPreloaded]);

  useEffect(() => {
    if (definedAmenities && definedAmenities.length > 0) {
      setAmenityDefs(definedAmenities);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const defs = await getAmenities();
        if (!cancelled) setAmenityDefs(defs || []);
      } catch {
        if (!cancelled) setAmenityDefs([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [definedAmenities]);

  const normalizeSelectedAmenityKeys = useCallback((raw: unknown): string[] => {
    try {
      if (typeof raw === "string") {
        const trimmed = raw.trim();
        if ((trimmed.startsWith("[") && trimmed.endsWith("]")) || (trimmed.startsWith("{") && trimmed.endsWith("}"))) {
          raw = JSON.parse(trimmed);
        }
      }
    } catch (e) { console.error("[ListingInfo] Failed to parse amenities JSON", e); }
    const out: string[] = [];
    const pushKey = (k: unknown) => {
      if (k == null) return;
      const s = String(k).trim();
      if (!s) return;
      out.push(s);
    };
    if (Array.isArray(raw)) {
      raw.forEach((item) => {
        if (typeof item === "string") pushKey(item);
        else if (item && typeof item === "object") {
          const obj = item as Record<string, unknown>;
          pushKey(obj.key ?? obj.slug ?? obj.name ?? obj.id);
        }
      });
    } else if (raw && typeof raw === "object") {
      Object.entries(raw).forEach(([k, v]) => {
        if (v) pushKey(k);
      });
    }
    return Array.from(new Set(out));
  }, []);

  const selectedAmenityKeys = useMemo(
    () => normalizeSelectedAmenityKeys(fullListing?.amenities ?? []),
    [fullListing?.amenities, normalizeSelectedAmenityKeys]
  );


  const transformedAmenityDefs = useMemo(() => {
    return amenityDefs.map((amenity) => ({
      id: amenity.id,
      name: amenity.name,
      icon: typeof amenity.icon === "string" ? amenity.icon : amenity.icon == null ? null : String(amenity.icon),
      createdAt: amenity.createdAt,
    }));
  }, [amenityDefs]);

  const opDaysStart = fullListing?.operationalDays?.start ?? "";
  const opDaysEnd = fullListing?.operationalDays?.end ?? "";
  const opHoursStart = fullListing?.operationalHours?.start ?? "";
  const opHoursEnd = fullListing?.operationalHours?.end ?? "";
  const carpetArea = fullListing?.carpetArea ?? "";
  const maximumPax = fullListing?.maximumPax ?? 0;
  const minimumBookingHours = fullListing?.minimumBookingHours ?? "";
  const type = Array.isArray(fullListing?.type) ? fullListing.type : [];

  const handleReviewSubmit = async () => {
    if (isReviewSubmitting) return;
    setIsReviewSubmitting(true);
    try {
      const result = await createReview({
        listingId: fullListing.id,
        reservationId: latestReservationId,
        rating: review.rating,
        comment: review.comment,
      });
      if (!result.success) {
        throw new Error(result.error || "Failed to submit review");
      }
      const data = await getReviews(fullListing.id);
      setReviews(data || []);
      setReview({ rating: 5, comment: "" });
    } catch (error) {
      console.error('[ListingInfo] Error submitting review:', error);
      toast.error(error instanceof Error ? error.message : "Failed to submit review");
    } finally {
      setIsReviewSubmitting(false);
    }
  };

  return (
    <div className="col-span-1 md:col-span-7 lg:col-span-7 xl:col-span-8 flex flex-col gap-8">
      {header}
      <div className="flex gap-2 justify-between items-start">
        <div className="flex flex-row items-center gap-3">
          <button
            type="button"
            onClick={() => hasHostAbout && setIsHostAboutOpen(true)}
            disabled={!hasHostAbout}
            aria-label={hasHostAbout ? `About ${user?.name ?? "the host"}` : undefined}
            className={hasHostAbout
              ? "rounded-full ring-2 ring-foreground/70 ring-offset-2 ring-offset-background transition hover:ring-foreground cursor-pointer"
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
        {fullListing.avgReviewRating && fullListing.avgReviewRating !== 0 && (
          <StarRating
            rating={fullListing.avgReviewRating}
            size={20}
            activeColor="text-warning"
            showText
          />
        )}
      </div>

      <Divider />

      {category && (
        <ListingCategory
          icon={category.icon}
          label={category.label}
          description={category.description}
        />
      )}

      <div className="text-base font-normal">
        <div
          className={cn(
            "relative transition-all duration-300",
            !isExpanded && shouldTruncate && "max-h-36 overflow-hidden mask-[linear-gradient(to_bottom,black_60%,transparent)]"
          )}
        >
          <SafeHtml html={processedDescription || description || ""} />
        </div>

        {shouldTruncate && (
          <button
            onClick={toggleExpand}
            className="inline-flex items-center gap-1 font-medium text-sm mt-2 text-foreground hover:underline cursor-pointer"
            type="button"
          >
            <span>{isExpanded ? "Show less" : "Show more"}</span>
            {isExpanded ? <FiChevronUp className="size-4" /> : <FiChevronDown className="size-4" />}
          </button>
        )}
      </div>

      <Divider />

      {fullListing.hasSets && fullListing.sets && fullListing.sets.length > 0 && (
        <>
          <SetSelector
            sets={fullListing.sets}
            selectedSetIds={selectedSetIds}
            onSetToggle={onSetToggle || (() => {})}
            onBookEntireStudio={hasPackages && !wholeStudioSuggestion ? scrollToPackages : undefined}
            includedSetId={includedSetId}
            pricingType={setPricingType}
            hours={setHours}
            disabled={isSetSelectionDisabled}
            selectedPackage={selectedPackage}
            availableSetIds={availableSetIds}
          />
          {wholeStudioSuggestion && onUsePackage && (
            <PackageSuggestion
              suggestion={wholeStudioSuggestion}
              onUsePackage={onUsePackage}
              onBrowsePackages={scrollToPackages}
            />
          )}
          <Divider />
        </>
      )}

      {(selectedAmenityKeys.length > 0 || (fullListing.otherAmenities?.length ?? 0) > 0) && (
        <>
          <Offers
            amenities={selectedAmenityKeys}
            definedAmenities={transformedAmenityDefs}
            customAmenities={fullListing.otherAmenities ?? []}
          />
          <Divider />
        </>
      )}

      {equipment ? (
        <>
          <EquipmentSection
            policy={equipment.policy}
            items={equipment.items}
            studioName={fullListing.title}
            includedLabel={equipmentIncludedLabel}
            note={equipmentNote}
            onAddonsChange={relayEquipment}
            disabled={equipmentDisabled}
          />
          <Divider />
        </>
      ) : null}

      {listingAddons.length > 0 && (
        <>
          <AddonsList addons={listingAddons} onChange={relayAddons} addonList={addonList} />
          <Divider />
        </>
      )}

      {hasPackages && (
        <>
          <section ref={packagesRef} className="scroll-mt-28">
            <PackageList
              packages={packages}
              onSelect={(pkg) => {
                onPackageSelect?.(pkg ?? null);
              }}
              selectedPackageId={selectedPackage?.id}
              hasSets={fullListing.hasSets}
              equipmentItems={equipment?.items}
              equipmentPolicy={equipment?.policy ?? null}
            />
          </section>
          <Divider />
        </>
      )}

      <div className="flex flex-col gap-4">
        <Heading as="h2" title="Where you'll be" variant="h5" />
        <Map center={getValidCenter()} area />
        {access && <AccessDetails access={access} />}
      </div>

      <Divider />

      <div className="flex flex-col gap-4">
        <Heading as="h2" title="Operational Timings" variant="h5" />
        <div className="flex gap-10">
          {(opDaysStart || opDaysEnd) && (
            <div>
              <strong>
                {opDaysStart} {opDaysStart && opDaysEnd && "-"} {opDaysEnd}
              </strong>
            </div>
          )}
          {(opHoursStart || opHoursEnd) && (
            <div>
              {opHoursStart} {opHoursStart && opHoursEnd && "-"} {opHoursEnd}
            </div>
          )}
        </div>
      </div>

      <Divider />

      <div className="flex flex-col gap-4">
        <Heading as="h2" title="Additional Information" variant="h5" />
        {(carpetArea || carpetArea === 0) && (
          <div className="flex gap-10">
            <div className="w-1/2">
              <strong>Carpet Area</strong>
            </div>
            <div>{carpetArea || 0} sqft</div>
          </div>
        )}
        {(maximumPax || maximumPax === 0) && (
          <div className="flex gap-10">
            <div className="w-1/2">
              <strong>Max People</strong>
            </div>
            <div>{maximumPax} People</div>
          </div>
        )}
        {(minimumBookingHours || minimumBookingHours === 0) && (
          <div className="flex gap-10">
            <div className="w-1/2">
              <strong>Min Booking Hours</strong>
            </div>
            <div>{minimumBookingHours || 0} Hrs</div>
          </div>
        )}
      </div>

      <Divider />

      <div className="flex flex-col gap-4">
        <Heading as="h2" title="Listed Services" variant="h5" />
        <div className="flex flex-wrap gap-2">
          {type.map((service: string, index: number) => (
            <Pill
              key={index}
              label={service}
              variant="secondary"
              size="sm"
            />
          ))}
          <p className="text-muted-foreground mt-3">
            <strong className="text-foreground">Note:</strong> Please utilize this space for its intended activities to make the most of your experience.
          </p>
        </div>
      </div>

      <Divider />

      {(reviews.length > 0 || canReview) && (
        <div className="flex flex-col gap-8">
          <div className="flex items-center justify-between">
            <Heading as="h2" title="Reviews" variant="h5" />
            <div className="text-lg font-semibold flex items-center gap-1.5">
              <span className="text-2xl">{reviews.length}</span>
              <span className="text-muted-foreground text-sm font-medium uppercase tracking-wider">Ratings</span>
            </div>
          </div>

          {reviews.length > 0 && (
            <>
              <div className="flex flex-col relative gap-4 pb-4">
                {reviews.map((rv) => (
                  <div className="flex items-center p-5  rounded-2xl border" key={rv.id}>
                    <div className="h-fit">
                      <Avatar src={rv.user?.image} size={45} />
                    </div>
                    <div className="pl-4 flex flex-col w-full gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="text-base font-bold">{rv.user?.name || rv.guestName || "Guest"}</div>
                        {rv.source === "WHATSAPP" && (
                          <Pill label="Shared via WhatsApp" size="xs" variant="neutral" />
                        )}
                      </div>
                      {rv.rating != null && <StarRating rating={rv.rating} size={13} />}
                      <div>
                        <p>{rv.comment}</p>
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {formatISTDate(rv.createdAt, {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <Divider />
            </>
          )}

          {canReview && (
            <>
              <div className="flex flex-col gap-4">
                <Heading as="h3" title="Submit your review" variant="h5" className="capitalize" />
                <div className="relative">
                  <div className="text-sm font-bold mb-2">Write your message</div>
                  <div className="flex w-full bg-background border border-border items-end px-2 py-2 rounded-xl">
                    <Textarea
                      id="review-comment"
                      value={review.comment}
                      onChange={(e) => setReview({ ...review, comment: e.target.value })}
                      className="min-h-30 border-0 focus:ring-0 p-0"
                      placeholder="Write your message"
                    />
                    <div className="w-4 h-4">
                      <Image src="/assets/edit.svg" height={18} width={18} className="w-full h-full object-contain" alt="Edit review" />
                    </div>
                  </div>
                </div>
                <div className="flex gap-2 items-center">
                  <span className="font-semibold">Rate</span>
                  <StarRating
                    interactive
                    rating={review.rating}
                    onRate={(v) => setReview({ ...review, rating: v })}
                    size={24}
                    activeColor="text-warning"
                    inactiveColor="text-muted-foreground"
                  />
                </div>
                <button type="button" onClick={handleReviewSubmit} disabled={isReviewSubmitting} data-testid="review-submit-button" className="rounded-full bg-foreground w-full py-2.5 text-background hover:opacity-90 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60">
                  Submit
                </button>
              </div>
              <Divider />
            </>
          )}
        </div>
      )}

      {!isRichTextEmpty(fullListing.customTerms) && (
        <>
          <div className="flex flex-col gap-3">
            <Heading as="h2" title="Terms & Conditions by Host" variant="h5" />
            <div className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
              <SafeHtml html={termsHtml} />
            </div>
            <button
              type="button"
              onClick={() => setIsTermsModalOpen(true)}
              className="text-sm font-medium underline text-foreground hover:opacity-80 cursor-pointer w-fit"
            >
              Show all host rules
            </button>

            <Modal
              isOpen={isTermsModalOpen}
              onCloseAction={() => setIsTermsModalOpen(false)}
              title="Terms & Conditions by Host"
              body={
                <div className="max-h-[60vh] overflow-y-auto pr-2 text-sm leading-relaxed text-foreground space-y-3">
                  <SafeHtml html={termsHtml} />
                </div>
              }
              customWidth="w-full max-w-2xl"
            />
          </div>
          <Divider />
        </>
      )}

      <div className="flex flex-col gap-4">
        <Heading as="h2" title="Cancellation Policy" variant="h5" />
        <p>{CANCELLATION_POLICY_SUMMARY}</p>
        <TextLink href="/cancellation" className="w-fit">Know more about Cancellation Policy</TextLink>

      </div>

      {hasHostAbout && (
        <Modal
          isOpen={isHostAboutOpen}
          onCloseAction={() => setIsHostAboutOpen(false)}
          customWidth="w-full md:w-4/6 lg:w-3/6 xl:w-2/6"
          body={
            <div className="flex flex-col items-center gap-4 text-center">
              <p className="text-lg font-semibold text-foreground">About the host</p>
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
    </div>
  );
}

export default ListingInfo;
