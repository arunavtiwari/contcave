"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import {
    FiCheck,
    FiClock,
    FiCopy,
    FiEdit,
    FiExternalLink,
    FiFileText,
    FiGlobe,
    FiLayers,
    FiMapPin,
    FiMessageCircle,
    FiPlus,
    FiShield,
    FiStar,
    FiX,
} from "react-icons/fi";
import { toast } from "sonner";

import {
    type AdminListingReview,
    type AdminListingReviewSummary,
    approveListingAction,
    getAdminListingReviewDetail,
    markInConversationAction,
    rejectListingAction,
} from "@/app/actions/listingActions";
import AdminFilterBar, { toolbarGroupClass } from "@/components/admin/AdminFilterBar";
import { AdminListingSkeletonRows, CuratedListingSkeletonRows, NAME_COLUMN_WIDTH } from "@/components/admin/AdminListingSkeletonRows";
import AdminPage from "@/components/admin/AdminPage";
import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import Pill from "@/components/ui/Pill";
import RowActions, { type RowAction } from "@/components/ui/RowActions";
import SafeHtml from "@/components/ui/SafeHtml";
import SearchInput from "@/components/ui/SearchInput";
import Select, { type SelectOption } from "@/components/ui/Select";
import Skeleton from "@/components/ui/Skeleton";
import StatCard, { StatGrid } from "@/components/ui/StatCard";
import {
    EmptyTable,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TablePagination,
    TableRow,
} from "@/components/ui/Table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import Textarea from "@/components/ui/Textarea";
import Tooltip from "@/components/ui/Tooltip";
import { adminEditListingHref } from "@/constants/adminNav";
import { usePublicSiteUrl } from "@/hooks/usePublicSiteUrl";
import { ADMIN_PAGE_SIZES } from "@/lib/admin/pagination";
import { cn, formatINR, formatISTDate, formatISTDateTime } from "@/lib/utils";

// Only opened from a row action, so its bundle loads on first use rather than with the
// listings table.
const ListingReviewsModal = dynamic(
    () => import("@/components/admin/ListingReviewsModal"),
    { ssr: false }
);

type ListingStatus = "PENDING" | "VERIFIED" | "REJECTED";
type ConfirmAction = "approve" | "reject" | null;
type ViewMode = "STANDARD" | "CURATED";

const STATUS_OPTIONS: Array<{ value: "ALL" | ListingStatus; label: string }> = [
    { value: "ALL", label: "All" },
    { value: "PENDING", label: "Pending" },
    { value: "VERIFIED", label: "Approved" },
    { value: "REJECTED", label: "Rejected" },
];

function statusVariant(status: ListingStatus) {
    if (status === "VERIFIED") return "success";
    if (status === "REJECTED") return "destructive";
    return "warning";
}

function statusLabel(status: ListingStatus) {
    if (status === "VERIFIED") return "Approved";
    if (status === "REJECTED") return "Rejected";
    return "Pending";
}

function yesNo(value: boolean | null | undefined) {
    return value ? "Yes" : "No";
}

function asList(value: unknown): string[] {
    return Array.isArray(value) ? value.map(String).filter(Boolean) : [];
}

function detailValue(value: unknown) {
    if (value === null || value === undefined || value === "") return "Not provided";
    if (typeof value === "boolean") return yesNo(value);
    if (Array.isArray(value)) return value.length ? value.join(", ") : "Not provided";
    if (typeof value === "object") return JSON.stringify(value, null, 2);
    return String(value);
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

function KycPill({ verified, size }: { verified: boolean; size?: "xs" | "sm" | "md" }) {
    return (
        <Pill
            label={verified ? "KYC Verified" : "KYC Incomplete"}
            icon={FiShield}
            variant={verified ? "success" : "warning"}
            size={size}
        />
);
}

function Detail({ label, value }: { label: string; value: unknown }) {
    return (
        <div className="min-w-0 rounded-xl border border-border bg-muted/30 p-3">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
            <dd className="mt-1 whitespace-pre-wrap wrap-break-word text-sm font-medium text-foreground">{detailValue(value)}</dd>
        </div>
    );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="space-y-3">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
            {children}
        </section>
    );
}

function DocumentLink({
    href,
    title,
    meta,
}: {
    href?: string;
    title: string;
    meta?: string;
}) {
    if (!href) {
        return (
            <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
                <FiFileText className="shrink-0" />
                <span>{title}: not available</span>
            </div>
        );
    }

    return (
        <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-3 text-sm transition hover:border-foreground/30 focus-visible:outline-none focus-visible:border-foreground"
        >
            <span className="flex min-w-0 items-center gap-3">
                <FiFileText className="shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                    <span className="block truncate font-medium text-foreground">{title}</span>
                    {meta && <span className="block text-xs text-muted-foreground">{meta}</span>}
                </span>
            </span>
            <FiExternalLink className="shrink-0 text-muted-foreground" />
        </a>
    );
}

function KycGrid({ listing }: { listing: AdminListingReview }) {
    const user = listing.user;
    const checks = [
        { label: "Email", value: user?.email_verified },
        { label: "Phone", value: user?.phone_verified },
        { label: "Aadhaar OCR", value: user?.aadhaar_verified },
        { label: "Bank", value: user?.bank_verified },
    ];

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
                <KycPill verified={Boolean(user?.is_verified)} size="sm" />
                {checks.map((check) => (
                    <Pill
                        key={check.label}
                        label={check.label}
                        icon={check.value ? FiCheck : FiX}
                        variant={check.value ? "success" : "neutral"}
                        size="sm"
                    />
                ))}
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <Detail label="Aadhaar Last 4" value={user?.aadhaar_last4 ? `**** ${user.aadhaar_last4}` : null} />
                <Detail label="Aadhaar Reference" value={user?.aadhaar_ref_id} />
                <Detail label="Bank Verified Name" value={user?.bank_verified_name} />
                <Detail label="Account Holder" value={user?.paymentDetails?.accountHolderName} />
                <Detail label="Bank" value={user?.paymentDetails?.bankName} />
                <Detail label="Account" value={user?.paymentDetails?.accountNumber} />
                <Detail label="IFSC" value={user?.paymentDetails?.ifscCode} />
                <Detail label="GSTIN" value={user?.paymentDetails?.gstin} />
                <Detail label="Company Name" value={user?.paymentDetails?.companyName} />
                <Detail label="Company Address" value={user?.paymentDetails?.companyAddress} />
                <Detail label="Cashfree Vendor" value={user?.paymentDetails?.cashfreeVendorId} />
            </div>
        </div>
    );
}

/** Same section rhythm as the loaded review, so the dialog holds its shape while fetching. */
function ReviewModalSkeleton() {
    return (
        <div className="space-y-8" aria-label="Loading listing review">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.1fr_0.9fr]">
                <div className="space-y-4">
                    <Skeleton className="aspect-video w-full rounded-xl" />
                    <div className="grid grid-cols-4 gap-2">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <Skeleton key={i} className="aspect-square w-full rounded-xl" />
                        ))}
                    </div>
                </div>
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                        {Array.from({ length: 3 }).map((_, i) => (
                            <Skeleton key={i} className="h-6 w-24 rounded-full" />
                        ))}
                    </div>
                    <div className="space-y-2">
                        <Skeleton className="h-8 w-3/4 rounded-lg" />
                        <Skeleton className="h-4 w-40 rounded" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <div key={i} className="space-y-1.5">
                                <Skeleton className="h-2.5 w-20 rounded" />
                                <Skeleton className="h-4 w-28 rounded" />
                            </div>
                        ))}
                    </div>
                    <Skeleton className="h-14 w-full rounded-xl" />
                </div>
            </div>

            {/* Host & KYC, Documents, Listing Details, Amenities, Add-ons, Sets, Packages */}
            {[3, 2, 4, 0, 3, 3, 2].map((fields, section) => (
                <div key={section} className="space-y-3">
                    <Skeleton className="h-4 w-36 rounded-md" />
                    {fields === 0 ? (
                        <div className="flex flex-wrap gap-2">
                            {Array.from({ length: 8 }).map((_, i) => (
                                <Skeleton key={i} className="h-6 w-20 rounded-full" />
                            ))}
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                            {Array.from({ length: fields }).map((_, i) => (
                                <div key={i} className="space-y-1.5">
                                    <Skeleton className="h-2.5 w-24 rounded" />
                                    <Skeleton className="h-4 w-full rounded" />
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
}

function ReviewModal({
    listing,
    isOpening,
    onClose,
    onRequestAction,
    isMutating,
}: {
    listing: AdminListingReview | null;
    isOpening?: boolean;
    onClose: () => void;
    onRequestAction: (action: ConfirmAction) => void;
    isMutating: boolean;
}) {
    const publicUrl = usePublicSiteUrl();

    if (!listing) {
        return (
            <Modal
                isOpen={Boolean(isOpening)}
                onCloseAction={onClose}
                title="Listing Review"
                customWidth="max-w-6xl"
                customHeight="max-h-[92vh]"
                body={<ReviewModalSkeleton />}
            />
        );
    }

    const previewHref = publicUrl(listing.share.path);
    const addons = Array.isArray(listing.addons) ? listing.addons as Array<Record<string, unknown>> : [];
    const allAmenities = [...asList(listing.amenities), ...asList(listing.otherAmenities)];
    const agreementUrl = listing.verifications.agreementPdf?.pdfUrl || listing.verifications.agreementPdf?.url;

    return (
        <Modal
            isOpen={Boolean(listing)}
            onCloseAction={onClose}
            title="Listing Review"
            customWidth="max-w-6xl"
            customHeight="max-h-[92vh]"
            body={
                <div className="space-y-8" data-testid="admin-listing-review-modal">
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.1fr_0.9fr]">
                        <div className="space-y-4">
                            <div className="relative aspect-video overflow-hidden rounded-xl border border-border bg-muted">
                                <Image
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
                                        <Image src={image} alt="" fill sizes="160px" className="object-cover" />
                                    </div>
                                ))}
                            </div>
                        </div>
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center gap-2">
                                <Pill label={statusLabel(listing.status)} variant={statusVariant(listing.status)} size="sm" />
                                {listing.listingType === "CURATED" && (
                                    <Pill label="ContCave Curated" variant="warning" size="sm" />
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
                                    label="Base Price"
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
                            {listing.status === "REJECTED" && <Detail label="Rejection Reason" value={listing.rejectionReason} />}
                        </div>
                    </div>

                    <Section title="Host & KYC">
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                            <Detail label="Host Name" value={listing.user?.name} />
                            <Detail label="Email" value={listing.user?.email} />
                            <Detail label="Phone" value={listing.user?.phone} />
                        </div>
                        <KycGrid listing={listing} />
                    </Section>

                    <Section title="Documents">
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
                    </Section>

                    {listing.videoSrc && (
                        <Section title="Video Tour">
                            <video src={listing.videoSrc} controls className="w-full max-w-2xl rounded-xl border border-border" />
                        </Section>
                    )}

                    <Section title="Listing Details">
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                            <Detail label="Carpet Area" value={`${listing.carpetArea} sq ft`} />
                            <Detail label="Maximum Pax" value={listing.maximumPax} />
                            <Detail label="Minimum Booking" value={`${listing.minimumBookingHours} hr`} />
                            <Detail label="Instant Booking" value={listing.instantBooking} />
                            <Detail label="Operational Days" value={listing.operationalDays} />
                            <Detail label="Operational Hours" value={listing.operationalHours} />
                            <Detail label="Shoot Types" value={listing.type} />
                            <Detail label="Actual Location" value={listing.actualLocation} />
                        </div>
                    </Section>

                    <Section title="Amenities">
                        <div className="flex flex-wrap gap-2">
                            {allAmenities.length > 0 ? allAmenities.map((item) => (
                                <Pill key={item} label={item} variant="subtle" size="xs" />
                            )) : <span className="text-sm text-muted-foreground">No amenities provided.</span>}
                        </div>
                    </Section>

                    <Section title="Add-ons">
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                            {addons.length > 0 ? addons.map((addon, index) => (
                                <Detail
                                    key={`${addon.name || index}`}
                                    label={String(addon.name || `Add-on ${index + 1}`)}
                                    value={`${formatINR(Number(addon.price || 0))} • Qty ${Number(addon.qty || 0)}`}
                                />
                            )) : <span className="text-sm text-muted-foreground">No add-ons defined.</span>}
                        </div>
                    </Section>

                    <Section title="Sets">
                        {listing.sets.length > 0 ? (
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                {listing.sets.map((set) => (
                                    <div key={set.id} className="overflow-hidden rounded-xl border border-border bg-background">
                                        <div className="relative aspect-video w-full bg-muted">
                                            {set.images.length > 0 ? (
                                                <Image src={set.images[0]} alt={set.name} fill className="object-cover" sizes="(max-width: 640px) 100vw, 33vw" />
                                            ) : (
                                                <div className="flex h-full items-center justify-center text-xs text-muted-foreground">No Image</div>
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
                    </Section>

                    <Section title="Packages">
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                            {listing.packages.length > 0 ? listing.packages.map((pkg) => (
                                <Detail
                                    key={pkg.id}
                                    label={pkg.title}
                                    value={`${formatINR(pkg.offeredPrice)} • ${pkg.durationHours} hr • ${pkg.features.join(", ") || "No features"}`}
                                />
                            )) : <Detail label="Packages" value="No packages defined" />}
                        </div>
                    </Section>

                    <Section title="Description">
                        <div className="rounded-xl border border-border bg-background p-4">
                            <SafeHtml html={listing.description} className="text-sm" />
                        </div>
                    </Section>

                    {listing.customTerms && (
                        <Section title="Custom Terms">
                            <div className="rounded-xl border border-border bg-background p-4">
                                <SafeHtml html={listing.customTerms} className="text-sm" />
                            </div>
                        </Section>
                    )}
                </div>
            }
            footer={
                <div className="flex flex-col gap-3 border-t border-border bg-background pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2">
                        <Button
                            label="Open Preview"
                            href={previewHref}
                            target="_blank"
                            variant="outline"
                            fit
                            icon={FiExternalLink}
                            data-testid="admin-review-open-preview"
                        />
                        <Button
                            label="Copy Link"
                            onClick={() => copyShareLink(previewHref, listing.share.expiresAt)}
                            variant="outline"
                            fit
                            icon={FiCopy}
                            data-testid="admin-review-copy-preview"
                        />
                        <Button
                            label="Edit Studio"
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

const DEFAULT_STATUS_COUNTS: Record<"ALL" | ListingStatus, number> = {
    ALL: 0,
    PENDING: 0,
    VERIFIED: 0,
    REJECTED: 0,
};

type AdminListingsClientProps = {
    listings: AdminListingReviewSummary[];
    selectedStatus: "ALL" | ListingStatus;
    listingType: ViewMode;
    page: number;
    pageSize: number;
    total: number;
    counts: Record<"ALL" | ListingStatus, number>;
    curatedCounts?: Record<"ALL" | ListingStatus, number>;
    curatedTotal: number;
    cities?: string[];
    search?: string;
    city?: string;
};

type ListingFilters = { search: string; city: string };

/** The listings URL for a view, keeping search and city filters when set. */
function listingsHref(view: ViewMode, status: string, page: number, pageSize: number, filters: ListingFilters) {
    const search = new URLSearchParams({ view, status, page: String(page), pageSize: String(pageSize) });
    if (filters.search) search.set("q", filters.search);
    if (filters.city) search.set("city", filters.city);
    return `/admin/dashboard/listings?${search.toString()}`;
}

export default function AdminListingsClient({
    listings,
    selectedStatus,
    listingType,
    page,
    pageSize,
    total,
    counts,
    curatedCounts = DEFAULT_STATUS_COUNTS,
    curatedTotal,
    cities = [],
    search = "",
    city = "",
}: AdminListingsClientProps) {
    const router = useRouter();
    const publicUrl = usePublicSiteUrl();
    const pageData = { listings, total, counts, curatedCounts, curatedTotal, page, pageSize };
    const filters: ListingFilters = { search, city };
    const [optimistic, setOptimistic] = useOptimistic<{ view: ViewMode; status: "ALL" | ListingStatus }>({ view: listingType, status: selectedStatus });
    const [isNavigating, startNavTransition] = useTransition();
    const [searchInput, setSearchInput] = useState(search);

    const [prevSearch, setPrevSearch] = useState(search);
    if (search !== prevSearch) {
        setPrevSearch(search);
        setSearchInput(search);
    }

    const viewMode = optimistic.view;
    const status = optimistic.status;
    const [selected, setSelected] = useState<AdminListingReview | null>(null);
    // Set the moment a row is clicked so the dialog can open on its skeleton.
    const [pendingReviewId, setPendingReviewId] = useState<string | null>(null);
    const requestedReviewId = useRef<string | null>(null);
    const [reviewsFor, setReviewsFor] = useState<{ id: string; title: string } | null>(null);
    const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
    const [rejectReason, setRejectReason] = useState("");
    const [isPending, startTransition] = useTransition();

    const standardListings = useMemo(() => viewMode === "STANDARD" ? pageData.listings : [], [pageData.listings, viewMode]);
    const curatedListings = useMemo(() => viewMode === "CURATED" ? pageData.listings : [], [pageData.listings, viewMode]);
    const visibleListings = standardListings;

    const outreachLabel = (listing: AdminListingReviewSummary) => {
        if (listing.inConversation) return { label: "In Conversation", variant: "success" as const };
        if (listing.notifyReminderAt) return { label: "Reminder Sent", variant: "info" as const };
        if (listing.notifyEmailSentAt) return { label: "Email Sent", variant: "warning" as const };
        return { label: "Not Sent", variant: "neutral" as const };
    };

    const openReview = (listingId: string) => {
        requestedReviewId.current = listingId;
        setPendingReviewId(listingId);
        startTransition(async () => {
            try {
                const detail = await getAdminListingReviewDetail(listingId);
                if (requestedReviewId.current !== listingId) return;
                if (!detail) {
                    toast.error("Listing review details are unavailable");
                    setPendingReviewId(null);
                    return;
                }
                setSelected(detail);
            } catch {
                toast.error("Listing review details are unavailable");
                setPendingReviewId(null);
            }
        });
    };

    const closeReview = () => {
        requestedReviewId.current = null;
        setSelected(null);
        setPendingReviewId(null);
    };

    const [sortField, setSortField] = useState<string | null>(null);
    const [sortDirection, setSortDirection] = useState<"asc" | "desc" | false>(false);

    const handleSort = (field: string) => {
        if (sortField === field) {
            if (sortDirection === "asc") {
                setSortDirection("desc");
            } else if (sortDirection === "desc") {
                setSortField(null);
                setSortDirection(false);
            }
        } else {
            setSortField(field);
            setSortDirection("asc");
        }
    };

    const sortedVisibleListings = useMemo(() => {
        if (!sortField || !sortDirection) return visibleListings;
        return [...visibleListings].sort((a, b) => {
            let cmp = 0;
            if (sortField === "title") {
                cmp = (a.title || "").localeCompare(b.title || "");
            } else if (sortField === "host") {
                cmp = (a.user?.name || "").localeCompare(b.user?.name || "");
            } else if (sortField === "status") {
                cmp = (a.status || "").localeCompare(b.status || "");
            } else if (sortField === "price") {
                cmp = (a.price || 0) - (b.price || 0);
            } else if (sortField === "createdAt") {
                cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
            }
            return sortDirection === "asc" ? cmp : -cmp;
        });
    }, [visibleListings, sortField, sortDirection]);

    const sortedCuratedListings = useMemo(() => {
        if (!sortField || !sortDirection) return curatedListings;
        return [...curatedListings].sort((a, b) => {
            let cmp = 0;
            if (sortField === "title") {
                cmp = (a.title || "").localeCompare(b.title || "");
            } else if (sortField === "city") {
                cmp = (a.locationValue || "").localeCompare(b.locationValue || "");
            } else if (sortField === "enquiries") {
                cmp = (a.enquiryCount || 0) - (b.enquiryCount || 0);
            } else if (sortField === "status") {
                cmp = (a.status || "").localeCompare(b.status || "");
            } else if (sortField === "createdAt") {
                cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
            }
            return sortDirection === "asc" ? cmp : -cmp;
        });
    }, [curatedListings, sortField, sortDirection]);

    const navigate = (
        nextView: ViewMode,
        nextStatus = status,
        nextPage = 1,
        nextPageSize = pageSize,
        nextFilters = filters
    ) =>
        startNavTransition(() => {
            setOptimistic({ view: nextView, status: nextStatus });
            router.push(listingsHref(nextView, nextStatus, nextPage, nextPageSize, nextFilters), { scroll: false });
        });

    useEffect(() => {
        const next = searchInput.trim();
        if (next === filters.search) return;
        const timer = window.setTimeout(() => navigate(viewMode, status, 1, pageData.pageSize, { ...filters, search: next }), 350);
        return () => window.clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchInput]);

    const cityChoices: SelectOption[] = useMemo(
        () => cities.map((name) => ({ value: name, label: name })),
        [cities]
    );
    const hasFilters = Boolean(filters.search || filters.city);

    const resetConfirm = () => {
        setConfirmAction(null);
        setRejectReason("");
    };

    const submitDecision = () => {
        if (!selected || !confirmAction) return;
        if (confirmAction === "reject" && rejectReason.trim().length < 10) {
            toast.error("Please enter at least 10 characters for the rejection reason.");
            return;
        }

        startTransition(async () => {
            const result = confirmAction === "approve"
                ? await approveListingAction({ listingId: selected.id })
                : await rejectListingAction({ listingId: selected.id, reason: rejectReason.trim() });

            if (result.success) {
                toast.success(confirmAction === "approve" ? "Listing approved" : "Listing rejected");
                resetConfirm();
                closeReview();
                router.refresh();
            } else {
                toast.error(result.error || "Failed to update listing");
            }
        });
    };

    const activeCounts = viewMode === "CURATED" ? (pageData.curatedCounts || DEFAULT_STATUS_COUNTS) : pageData.counts;

    const listingActions = (listing: AdminListingReviewSummary): RowAction[] => [
        { label: "Open details", icon: FiExternalLink, onSelect: () => openReview(listing.id) },
        { label: "Edit studio", icon: FiEdit, href: adminEditListingHref(listing.id) },
        { label: "Reviews", icon: FiStar, onSelect: () => setReviewsFor({ id: listing.id, title: listing.title }) },
    ];

    const markInConversation = (listingId: string) => startTransition(async () => {
        const result = await markInConversationAction({ listingId, inConversation: true });
        if (!result.success) {
            toast.error(result.error || "Failed to update outreach status");
            return;
        }
        toast.success("Listing marked in conversation");
        router.refresh();
    });

    return (
            <AdminPage
                stats={(
                <StatGrid columns={4}>
                    <StatCard label={viewMode === "CURATED" ? "All Curated" : "All Listings"} value={activeCounts?.ALL} icon={FiLayers} tone="info" />
                    <StatCard label="Pending" value={activeCounts?.PENDING} icon={FiClock} tone="warning" />
                    <StatCard label="Approved" value={activeCounts?.VERIFIED} icon={FiCheck} tone="success" />
                    <StatCard label="Rejected" value={activeCounts?.REJECTED} icon={FiX} tone="danger" />
                </StatGrid>
                )}
                toolbar={(
                <AdminFilterBar
                    tabs={(
                        <div className={toolbarGroupClass}>
                            <Tabs
                                value={viewMode}
                                onValueChange={(m) => navigate(m as ViewMode, status)}
                                className="w-fit gap-0"
                            >
                                <TabsList aria-label="Listing type">
                                    <TabsTrigger value="STANDARD" count={pageData.counts.ALL}>
                                        Verified
                                    </TabsTrigger>
                                    <TabsTrigger value="CURATED" count={pageData.curatedCounts?.ALL ?? pageData.curatedTotal}>
                                        Curated
                                    </TabsTrigger>
                                </TabsList>
                            </Tabs>
                            <Tabs
                                value={status}
                                onValueChange={(val) => navigate(viewMode, val as "ALL" | ListingStatus)}
                                className="w-fit gap-0"
                            >
                                <TabsList aria-label="Listing status filters">
                                    {STATUS_OPTIONS.map((option) => (
                                        <TabsTrigger
                                            key={option.value}
                                            value={option.value}
                                            count={activeCounts[option.value]}
                                        >
                                            {option.label}
                                        </TabsTrigger>
                                    ))}
                                </TabsList>
                            </Tabs>
                        </div>
                    )}
                >
                    <div className="sm:w-72">
                        <SearchInput
                            id="admin-listing-search"
                            aria-label="Search listings"
                            value={searchInput}
                            onChange={(event) => setSearchInput(event.target.value)}
                            onClear={() => setSearchInput("")}
                            placeholder="Search by studio, owner or email"
                            data-testid="admin-listing-search"
                        />
                    </div>
                    <div className="sm:w-56">
                        <Select
                            id="admin-listing-city"
                            aria-label="Filter by city"
                            placeholder="All cities"
                            isSearchable
                            isClearable
                            options={cityChoices}
                            value={cityChoices.find((option) => option.value === filters.city) || null}
                            onChange={(option) => navigate(viewMode, status, 1, pageData.pageSize, {
                                ...filters,
                                city: (option as SelectOption | null)?.value || "",
                            })}
                        />
                    </div>
                    {hasFilters && (
                        <Button
                            label="Clear filters"
                            variant="ghost"
                            size="sm"
                            fit
                            onClick={() => {
                                setSearchInput("");
                                navigate(viewMode, status, 1, pageData.pageSize, { search: "", city: "" });
                            }}
                        />
                    )}
                    {viewMode === "CURATED" && (
                        <Button label="New curated" icon={FiPlus} href="/admin/dashboard/listings/curated" size="sm" fit />
                    )}
                </AdminFilterBar>
                )}
            >
                {viewMode === "CURATED" ? (
                    curatedListings.length === 0 && !isNavigating ? (
                        <EmptyTable
                            icon={FiLayers}
                            label={hasFilters ? "No curated listings match these filters" : "No curated listings in this view"}
                            description={hasFilters ? "Try another name or city, or clear the filters." : status === "ALL" ? "Create one with New curated." : "Change the status filter to review another queue."}
                        />
                    ) : (
                        <Table
                            footer={
                                <TablePagination
                                    page={pageData.page}
                                    pageSize={pageData.pageSize}
                                    total={pageData.total}
                                    pageSizeOptions={[...ADMIN_PAGE_SIZES]}
                                    onPageSizeChange={(newSize) => navigate(viewMode, status, 1, newSize)}
                                    label="curated listings"
                                    hrefForPage={(nextPage, nextSize) => listingsHref(viewMode, status, nextPage, nextSize || pageData.pageSize, filters)}
                                    onPageChange={(nextPage) => navigate(viewMode, status, nextPage, pageData.pageSize)}
                                />
                            }
                        >
                            <TableHeader>
                                <TableRow>
                                    <TableHead
                                        className={NAME_COLUMN_WIDTH}
                                        sortable
                                        sortDirection={sortField === "title" ? sortDirection : false}
                                        onSort={() => handleSort("title")}
                                    >
                                        Name
                                    </TableHead>
                                    <TableHead
                                        sortable
                                        sortDirection={sortField === "city" ? sortDirection : false}
                                        onSort={() => handleSort("city")}
                                    >
                                        City
                                    </TableHead>
                                    <TableHead
                                        className="text-right"
                                        sortable
                                        sortDirection={sortField === "enquiries" ? sortDirection : false}
                                        onSort={() => handleSort("enquiries")}
                                    >
                                        Enquiries
                                    </TableHead>
                                    <TableHead
                                        className="text-center"
                                        sortable
                                        sortDirection={sortField === "status" ? sortDirection : false}
                                        onSort={() => handleSort("status")}
                                    >
                                        Status
                                    </TableHead>
                                    <TableHead className="text-center">Outreach status</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isNavigating ? (
                                    <CuratedListingSkeletonRows count={Math.min(pageData.pageSize, pageData.total || 5)} />
                                ) : (
                                    sortedCuratedListings.map(listing => {
                                        const { label, variant } = outreachLabel(listing);
                                        const isHighPriority = (listing.enquiryCount ?? 0) >= 3;
                                        return (
                                            <TableRow key={listing.id}>
                                                <TableCell>
                                                    <div className={cn("flex items-center gap-3", NAME_COLUMN_WIDTH)}>
                                                        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
                                                            <Image
                                                                src={listing.imageSrc[0] || "/assets/listing-image-default.png"}
                                                                alt={listing.title}
                                                                fill
                                                                sizes="48px"
                                                                className="object-cover"
                                                            />
                                                        </div>
                                                        <div className="min-w-0">
                                                            <Tooltip content={listing.title}><div className="truncate text-sm font-semibold text-foreground">{listing.title}</div></Tooltip>
                                                            {isHighPriority && <Pill label="High Priority" variant="destructive" size="xs" className="mt-1" />}
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-sm text-muted-foreground">{listing.locationValue}</TableCell>
                                                <TableCell className="text-right text-sm font-semibold text-foreground tabular-nums">{listing.enquiryCount ?? 0}</TableCell>
                                                <TableCell className="text-center">
                                                    <Pill label={statusLabel(listing.status)} variant={statusVariant(listing.status)} size="xs" />
                                                </TableCell>
                                                <TableCell className="text-center">
                                                    <Pill label={label} variant={variant} size="xs" />
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <RowActions
                                                        ariaLabel={`Actions for ${listing.title}`}
                                                        disabled={isPending}
                                                        actions={[
                                                            ...listingActions(listing),
                                                            { label: "View public page", icon: FiGlobe, onSelect: () => window.open(publicUrl(listing.share.path), "_blank", "noopener,noreferrer") },
                                                            ...(listing.inConversation ? [] : [{ label: "Mark in conversation", icon: FiMessageCircle, onSelect: () => markInConversation(listing.id) }]),
                                                        ]}
                                                    />
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })
                                )}
                            </TableBody>
                        </Table>
                    )
                ) : (
                    visibleListings.length === 0 && !isNavigating ? (
                        <EmptyTable
                            icon={FiShield}
                            label={hasFilters ? "No listings match these filters" : "No listings in this view"}
                            description={hasFilters ? "Try another name or city, or clear the filters." : "Change the status filter to review another queue."}
                        />
                    ) : (
                        <Table
                            footer={
                                <TablePagination
                                    page={pageData.page}
                                    pageSize={pageData.pageSize}
                                    total={pageData.total}
                                    pageSizeOptions={[...ADMIN_PAGE_SIZES]}
                                    onPageSizeChange={(newSize) => navigate(viewMode, status, 1, newSize)}
                                    label="listings"
                                    hrefForPage={(nextPage, nextSize) => listingsHref(viewMode, status, nextPage, nextSize || pageData.pageSize, filters)}
                                    onPageChange={(nextPage) => navigate(viewMode, status, nextPage, pageData.pageSize)}
                                />
                            }
                        >
                            <TableHeader>
                                <TableRow>
                                    <TableHead
                                        className={NAME_COLUMN_WIDTH}
                                        sortable
                                        sortDirection={sortField === "title" ? sortDirection : false}
                                        onSort={() => handleSort("title")}
                                    >
                                        Name
                                    </TableHead>
                                    <TableHead
                                        sortable
                                        sortDirection={sortField === "host" ? sortDirection : false}
                                        onSort={() => handleSort("host")}
                                    >
                                        Host
                                    </TableHead>
                                    <TableHead
                                        className="text-center"
                                        sortable
                                        sortDirection={sortField === "status" ? sortDirection : false}
                                        onSort={() => handleSort("status")}
                                    >
                                        Status
                                    </TableHead>
                                    <TableHead
                                        className="text-right"
                                        sortable
                                        sortDirection={sortField === "price" ? sortDirection : false}
                                        onSort={() => handleSort("price")}
                                    >
                                        Price
                                    </TableHead>
                                    <TableHead
                                        sortable
                                        sortDirection={sortField === "createdAt" ? sortDirection : false}
                                        onSort={() => handleSort("createdAt")}
                                    >
                                        Submitted
                                    </TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isNavigating ? (
                                    <AdminListingSkeletonRows count={Math.min(pageData.pageSize, pageData.total || 6)} />
                                ) : (
                                    sortedVisibleListings.map((listing) => (
                                        <TableRow key={listing.id}>
                                            <TableCell>
                                                <div className={cn("flex items-center gap-3", NAME_COLUMN_WIDTH)}>
                                                    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
                                                        <Image
                                                            src={listing.imageSrc[0] || "/assets/listing-image-default.png"}
                                                            alt={listing.title}
                                                            fill
                                                            sizes="48px"
                                                            className="object-cover"
                                                        />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <Tooltip content={listing.title}><div className="truncate text-sm font-semibold text-foreground">{listing.title}</div></Tooltip>
                                                        <div className="truncate text-xs text-muted-foreground">{listing.category} • {listing.locationValue}</div>
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="min-w-52 space-y-1">
                                                    <div className="truncate text-sm font-medium text-foreground">{listing.user?.name || "Unknown host"}</div>
                                                    <div className="truncate text-xs text-muted-foreground">{listing.user?.email || "No email"}</div>
                                                    <KycPill verified={Boolean(listing.user?.is_verified)} size="xs" />
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-center">
                                                <Pill label={statusLabel(listing.status)} variant={statusVariant(listing.status)} size="xs" />
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap text-right text-sm font-semibold text-foreground tabular-nums">
                                                {listing.price != null ? formatINR(listing.price) : "—"}
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                                                {formatISTDate(listing.createdAt, { day: "numeric", month: "short", year: "numeric" })}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <RowActions
                                                    ariaLabel={`Actions for ${listing.title}`}
                                                    disabled={isPending}
                                                    actions={listingActions(listing)}
                                                />
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    )
                )}

                <ReviewModal
                    listing={selected}
                    isOpening={Boolean(pendingReviewId) && !selected}
                    onClose={closeReview}
                    onRequestAction={setConfirmAction}
                    isMutating={isPending}
                />

                {reviewsFor && (
                    <ListingReviewsModal
                        listing={reviewsFor}
                        onClose={() => setReviewsFor(null)}
                    />
                )}

                {selected && confirmAction && (
                    <Modal
                        isOpen={Boolean(confirmAction)}
                        onCloseAction={() => !isPending && resetConfirm()}
                        onSubmitAction={submitDecision}
                        title={confirmAction === "approve" ? "Approve Listing" : "Reject Listing"}
                        actionLabel={confirmAction === "approve" ? "Approve Listing" : "Reject Listing"}
                        primaryActionVariant={confirmAction === "approve" ? "default" : "destructive"}
                        secondaryActionLabel="Cancel"
                        secondaryActionAction={() => !isPending && resetConfirm()}
                        nestedModal
                        disabled={isPending}
                        isLoading={isPending}
                        customWidth="max-w-lg"
                        body={
                            <div className="space-y-4" data-testid="admin-listing-confirm-modal">
                                <p className="text-sm leading-6 text-muted-foreground">
                                    Are you sure you want to {confirmAction === "approve" ? "approve" : "reject"} <span className="font-semibold text-foreground">{selected.title}</span>?
                                </p>
                                {confirmAction === "reject" && (
                                    <div>
                                        <Textarea
                                            id="listing-rejection-reason"
                                            label="Rejection reason"
                                            value={rejectReason}
                                            onChange={(event) => setRejectReason(event.target.value)}
                                            minLength={10}
                                            maxLength={500}
                                            rows={5}
                                            className="resize-none"
                                            placeholder="Explain what needs to be corrected before this listing can be approved."
                                            disabled={isPending}
                                        />
                                        <div className="mt-1 text-right text-xs text-muted-foreground">{rejectReason.trim().length}/500</div>
                                    </div>
                                )}
                            </div>
                        }
                    />
                )}
            </AdminPage>
    );
}
