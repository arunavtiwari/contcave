import { FiCopy, FiEdit, FiExternalLink, FiMapPin } from "react-icons/fi";
import { toast } from "sonner";

import type { AdminListingReview } from "@/app/actions/listingActions";
import KycPill from "@/components/admin/listings/KycPill";
import type { ListingDecision } from "@/components/admin/listings/ListingDecisionModal";
import ListingReviewSkeleton from "@/components/admin/listings/ListingReviewSkeleton";
import { Detail, DocumentLink, KycGrid } from "@/components/admin/listings/reviewFields";
import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import { DetailSection } from "@/components/ui/DetailList";
import Pill from "@/components/ui/Pill";
import SafeHtml from "@/components/ui/SafeHtml";
import StoredImage from "@/components/ui/StoredImage";
import { adminEditListingHref } from "@/constants/adminNav";
import { usePublicSiteUrl } from "@/hooks/usePublicSiteUrl";
import { listingStatusLabel, listingStatusVariant } from "@/lib/admin/listingStatus";
import { formatINR, formatISTDateTime } from "@/lib/utils";

function asList(value: unknown): string[] {
    return Array.isArray(value) ? value.map(String).filter(Boolean) : [];
}

function fileSize(bytes?: number) {
    if (!bytes) return "File";
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

async function copyShareLink(url: string, expiresAt: string | null) {
    try {
        await navigator.clipboard.writeText(url);
        toast.success(expiresAt ? `Preview link copied. It works until ${formatISTDateTime(expiresAt)}.` : "Studio link copied");
    } catch {
        toast.error("Couldn't copy the link");
    }
}

export default function ListingReviewModal({
    listing,
    isOpening,
    onClose,
    onRequestAction,
    isMutating,
}: {
    listing: AdminListingReview | null;
    isOpening: boolean;
    onClose: () => void;
    onRequestAction: (action: ListingDecision) => void;
    isMutating: boolean;
}) {
    const publicUrl = usePublicSiteUrl();

    if (!listing) {
        return (
            <Modal
                isOpen={isOpening}
                onCloseAction={onClose}
                title="Listing review"
                customWidth="max-w-6xl"
                customHeight="max-h-[92dvh]"
                body={<ListingReviewSkeleton />}
            />
        );
    }

    const previewHref = publicUrl(listing.share.path);
    const addons = Array.isArray(listing.addons) ? listing.addons as Array<Record<string, unknown>> : [];
    const allAmenities = [...asList(listing.amenities), ...asList(listing.otherAmenities)];
    const agreementUrl = listing.verifications.agreementPdf?.pdfUrl || listing.verifications.agreementPdf?.url;

    return (
        <Modal
            isOpen
            onCloseAction={onClose}
            title="Listing review"
            customWidth="max-w-6xl"
            customHeight="max-h-[92dvh]"
            body={
                <div className="space-y-8" data-testid="admin-listing-review-modal">
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.1fr_0.9fr]">
                        <div className="space-y-4">
                            <div className="relative aspect-video overflow-hidden rounded-xl border border-border bg-muted">
                                <StoredImage
                                    src={listing.imageSrc[0] || "/assets/listing-image-default.png"}
                                    alt={listing.title}
                                    fill
                                    sizes="(max-width: 1024px) 100vw, 55vw"
                                    className="object-cover"
                                />
                            </div>
                            <div className="grid grid-cols-4 gap-2">
                                {listing.imageSrc.slice(1, 5).map((image) => (
                                    <div key={image} className="relative aspect-square overflow-hidden rounded-xl border border-border bg-muted">
                                        <StoredImage src={image} alt="" fill sizes="160px" className="object-cover" />
                                    </div>
                                ))}
                            </div>
                        </div>
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center gap-2">
                                <Pill label={listingStatusLabel(listing.status)} variant={listingStatusVariant(listing.status)} size="sm" />
                                {listing.listingType === "CURATED" && (
                                    <Pill label="ContCave curated" variant="warning" size="sm" />
                                )}
                                <KycPill verified={Boolean(listing.user?.is_verified)} size="sm" />
                                <Pill label={listing.active ? "Active" : "Inactive"} variant={listing.active ? "success" : "neutral"} size="sm" />
                            </div>
                            <div>
                                <h2 className="font-serif text-3xl font-semibold leading-tight text-foreground">{listing.title}</h2>
                                <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                                    <FiMapPin /> {listing.locationValue}
                                </p>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <Detail label="Category" value={listing.category} />
                                <Detail
                                    label="Base price"
                                    value={
                                        listing.price != null
                                            ? formatINR(listing.price)
                                            : listing.priceRangeMin && listing.priceRangeMax
                                            ? `₹${listing.priceRangeMin.toLocaleString("en-IN")}${listing.priceRangeMax !== listing.priceRangeMin ? `–${listing.priceRangeMax.toLocaleString("en-IN")}` : ""}`
                                            : "Price on Demand"
                                    }
                                />
                                <Detail label="Submitted" value={formatISTDateTime(listing.createdAt)} />
                                <Detail label="Reviewed" value={listing.reviewedAt ? formatISTDateTime(listing.reviewedAt) : null} />
                            </div>
                            <DocumentLink
                                href={previewHref}
                                title="Open public preview"
                                meta={listing.share.expiresAt
                                    ? `Shareable preview link, valid until ${formatISTDateTime(listing.share.expiresAt)}`
                                    : "Live listing page"}
                            />
                            {listing.status === "REJECTED" && <Detail label="Rejection reason" value={listing.rejectionReason} />}
                        </div>
                    </div>

                    <DetailSection bordered={false} title="Host & KYC">
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                            <Detail label="Host name" value={listing.user?.name} />
                            <Detail label="Email" value={listing.user?.email} />
                            <Detail label="Phone" value={listing.user?.phone} />
                        </div>
                        <KycGrid listing={listing} />
                    </DetailSection>

                    <DetailSection bordered={false} title="Documents">
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            {listing.verifications.documents.length > 0 ? listing.verifications.documents.map((doc, index) => (
                                <DocumentLink
                                    key={`${doc.url || doc.original_filename || index}`}
                                    href={doc.url}
                                    title={doc.original_filename || doc.name || `Verification document ${index + 1}`}
                                    meta={fileSize(doc.bytes)}
                                />
                            )) : (
                                <DocumentLink title="Verification documents" />
                            )}
                            <DocumentLink href={agreementUrl} title="Signed agreement PDF" meta="Private document" />
                        </div>
                    </DetailSection>

                    {listing.videoSrc && (
                        <DetailSection bordered={false} title="Video tour">
                            <video src={listing.videoSrc} controls className="w-full max-w-2xl rounded-xl border border-border" />
                        </DetailSection>
                    )}

                    <DetailSection bordered={false} title="Listing details">
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                            <Detail label="Carpet area" value={`${listing.carpetArea} sq ft`} />
                            <Detail label="Maximum pax" value={listing.maximumPax} />
                            <Detail label="Minimum booking" value={`${listing.minimumBookingHours} hr`} />
                            <Detail label="Instant booking" value={listing.instantBooking} />
                            <Detail label="Operational days" value={listing.operationalDays} />
                            <Detail label="Operational hours" value={listing.operationalHours} />
                            <Detail label="Shoot types" value={listing.type} />
                            <Detail label="Actual location" value={listing.actualLocation} />
                        </div>
                    </DetailSection>

                    <DetailSection bordered={false} title="Amenities">
                        <div className="flex flex-wrap gap-2">
                            {allAmenities.length > 0 ? allAmenities.map((item) => (
                                <Pill key={item} label={item} variant="subtle" size="xs" />
                            )) : <span className="text-sm text-muted-foreground">No amenities provided.</span>}
                        </div>
                    </DetailSection>

                    <DetailSection bordered={false} title="Add-ons">
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                            {addons.length > 0 ? addons.map((addon, index) => (
                                <Detail
                                    key={`${addon.name || index}`}
                                    label={String(addon.name || `Add-on ${index + 1}`)}
                                    value={`${formatINR(Number(addon.price || 0))} • Qty ${Number(addon.qty || 0)}`}
                                />
                            )) : <span className="text-sm text-muted-foreground">No add-ons defined.</span>}
                        </div>
                    </DetailSection>

                    <DetailSection bordered={false} title="Sets">
                        {listing.sets.length > 0 ? (
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                {listing.sets.map((set) => (
                                    <div key={set.id} className="overflow-hidden rounded-xl border border-border bg-background">
                                        <div className="relative aspect-video w-full bg-muted">
                                            {set.images.length > 0 ? (
                                                <StoredImage src={set.images[0]} alt={set.name} fill className="object-cover" sizes="(max-width: 640px) 100vw, 33vw" />
                                            ) : (
                                                <div className="flex h-full items-center justify-center text-xs text-muted-foreground">No image</div>
                                            )}
                                        </div>
                                        <div className="p-3">
                                            <div className="font-semibold text-foreground">{set.name}</div>
                                            <div className="mt-1 text-sm text-muted-foreground">{formatINR(set.price)} • {set.images.length} images</div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <Detail label="Sets" value={listing.hasSets ? "No set data provided" : "Entire studio listing"} />
                        )}
                    </DetailSection>

                    <DetailSection bordered={false} title="Packages">
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                            {listing.packages.length > 0 ? listing.packages.map((pkg) => (
                                <Detail
                                    key={pkg.id}
                                    label={pkg.title}
                                    value={`${formatINR(pkg.offeredPrice)} • ${pkg.durationHours} hr • ${pkg.features.join(", ") || "No features"}`}
                                />
                            )) : <Detail label="Packages" value="No packages defined" />}
                        </div>
                    </DetailSection>

                    <DetailSection bordered={false} title="Description">
                        <div className="rounded-xl border border-border bg-background p-4">
                            <SafeHtml html={listing.description} className="text-sm" />
                        </div>
                    </DetailSection>

                    {listing.customTerms && (
                        <DetailSection bordered={false} title="Custom terms">
                            <div className="rounded-xl border border-border bg-background p-4">
                                <SafeHtml html={listing.customTerms} className="text-sm" />
                            </div>
                        </DetailSection>
                    )}
                </div>
            }
            footer={
                <div className="flex flex-col gap-3 border-t border-border bg-background pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2">
                        <Button
                            label="Open preview"
                            href={previewHref}
                            target="_blank"
                            variant="outline"
                            fit
                            icon={FiExternalLink}
                            data-testid="admin-review-open-preview"
                        />
                        <Button
                            label="Copy link"
                            onClick={() => copyShareLink(previewHref, listing.share.expiresAt)}
                            variant="outline"
                            fit
                            icon={FiCopy}
                            data-testid="admin-review-copy-preview"
                        />
                        <Button
                            label="Edit studio"
                            href={adminEditListingHref(listing.id)}
                            variant="outline"
                            fit
                            icon={FiEdit}
                            data-testid="admin-review-edit-studio"
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        {listing.status !== "VERIFIED" && (
                            <Button
                                label="Reject"
                                variant="destructive"
                                outline
                                fit
                                disabled={isMutating || listing.status === "REJECTED"}
                                onClick={() => onRequestAction("reject")}
                                data-testid="admin-review-reject"
                            />
                        )}
                        {listing.status !== "VERIFIED" && (
                            <Button
                                label="Approve"
                                variant="default"
                                fit
                                disabled={isMutating}
                                onClick={() => onRequestAction("approve")}
                                data-testid="admin-review-approve"
                            />
                        )}
                    </div>
                </div>
            }
        />
    );
}
