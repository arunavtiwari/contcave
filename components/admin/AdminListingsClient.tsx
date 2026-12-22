"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useOptimistic, useState, useTransition } from "react";
import { FiCheck, FiClock, FiEdit, FiExternalLink, FiGlobe, FiLayers, FiMessageCircle, FiPlus, FiShield, FiStar, FiX } from "react-icons/fi";
import { toast } from "sonner";

import { type AdminListingReviewPage, type AdminListingReviewSummary, markInConversationAction } from "@/app/actions/listingActions";
import AdminFilterBar, { toolbarGroupClass } from "@/components/admin/AdminFilterBar";
import { LISTING_SKELETON_ROWS } from "@/components/admin/AdminListingSkeletonRows";
import AdminPage from "@/components/admin/AdminPage";
import ListingDecisionModal, { type ListingDecision } from "@/components/admin/listings/ListingDecisionModal";
import { LISTING_ROWS } from "@/components/admin/listings/ListingRow";
import ListingsTableHeader from "@/components/admin/listings/ListingsTableHeader";
import {
    listingsHref,
    type ListingSort,
    type ListingsQuery,
    type ListingStatusFilter,
    type ListingView,
    nextListingSort,
    sortListings,
} from "@/components/admin/listings/listingsView";
import { useListingReview } from "@/components/admin/listings/useListingReview";
import Button from "@/components/ui/Button";
import Combobox, { type ComboboxOption } from "@/components/ui/Combobox";
import RowActions, { type RowAction } from "@/components/ui/RowActions";
import SearchInput from "@/components/ui/SearchInput";
import StatCard, { StatGrid } from "@/components/ui/StatCard";
import { EmptyTable, Table, TableBody, TablePagination } from "@/components/ui/Table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { adminEditListingHref } from "@/constants/adminNav";
import { usePublicSiteUrl } from "@/hooks/usePublicSiteUrl";
import { ADMIN_PAGE_SIZES } from "@/lib/admin/pagination";

const ListingReviewModal = dynamic(() => import("@/components/admin/listings/ListingReviewModal"), { ssr: false });
const ListingReviewsModal = dynamic(() => import("@/components/admin/ListingReviewsModal"), { ssr: false });

const SEARCH_DELAY_MS = 350;

const STATUS_OPTIONS: Array<{ value: ListingStatusFilter; label: string }> = [
    { value: "ALL", label: "All" },
    { value: "PENDING", label: "Pending" },
    { value: "VERIFIED", label: "Approved" },
    { value: "REJECTED", label: "Rejected" },
];

const VIEW_COPY = {
    STANDARD: { icon: FiShield, noun: "listings", emptyAll: "Change the status filter to review another queue.", skeletonRows: 6 },
    CURATED: { icon: FiLayers, noun: "curated listings", emptyAll: "Create one with New curated.", skeletonRows: 5 },
} as const;

type Props = AdminListingReviewPage & { selectedStatus: ListingStatusFilter; listingType: ListingView };

export default function AdminListingsClient({
    listings,
    selectedStatus,
    listingType,
    page,
    pageSize,
    total,
    counts,
    curatedCounts,
    cities,
    search,
    city,
}: Props) {
    const router = useRouter();
    const publicUrl = usePublicSiteUrl();
    const [query, setOptimisticQuery] = useOptimistic<ListingsQuery>({ view: listingType, status: selectedStatus, search, city });
    const [isNavigating, startNavTransition] = useTransition();
    const [isMutating, startTransition] = useTransition();
    const [searchInput, setSearchInput] = useState(search);
    const [reviewsFor, setReviewsFor] = useState<{ id: string; title: string } | null>(null);
    const [decision, setDecision] = useState<ListingDecision | null>(null);
    const [sort, setSort] = useState<ListingSort>(null);
    const review = useListingReview();

    const [prevSearch, setPrevSearch] = useState(search);
    if (search !== prevSearch) {
        setPrevSearch(search);
        if (searchInput.trim() === prevSearch) setSearchInput(search);
    }

    const navigate = (next: Partial<ListingsQuery>, nextPage = 1, nextPageSize = pageSize) =>
        startNavTransition(() => {
            const target = { ...query, ...next };
            setOptimisticQuery(target);
            router.push(listingsHref(target, nextPage, nextPageSize), { scroll: false });
        });

    const applySearch = useEffectEvent((nextSearch: string) => {
        if (nextSearch !== query.search) navigate({ search: nextSearch });
    });

    useEffect(() => {
        const timer = window.setTimeout(() => applySearch(searchInput.trim()), SEARCH_DELAY_MS);
        return () => window.clearTimeout(timer);
    }, [searchInput]);

    const cityChoices: ComboboxOption[] = useMemo(() => cities.map((name) => ({ value: name, label: name })), [cities]);
    const sortedListings = useMemo(() => sortListings(listings, query.view, sort), [listings, query.view, sort]);

    const isCurated = query.view === "CURATED";
    const hasFilters = Boolean(query.search || query.city);
    const activeCounts = isCurated ? curatedCounts : counts;
    const { icon: emptyIcon, noun, emptyAll, skeletonRows } = VIEW_COPY[query.view];
    const Row = LISTING_ROWS[query.view];
    const SkeletonRows = LISTING_SKELETON_ROWS[query.view];

    const markInConversation = (listingId: string) => startTransition(async () => {
        const result = await markInConversationAction({ listingId, inConversation: true });
        if (!result.success) {
            toast.error(result.error || "Failed to update outreach status");
            return;
        }
        toast.success("Listing marked in conversation");
        router.refresh();
    });

    const listingActions = (listing: AdminListingReviewSummary): RowAction[] => [
        { label: "Open details", icon: FiExternalLink, onSelect: () => review.openReview(listing.id) },
        { label: "Edit studio", icon: FiEdit, href: adminEditListingHref(listing.id) },
        { label: "Reviews", icon: FiStar, onSelect: () => setReviewsFor({ id: listing.id, title: listing.title }) },
        ...(isCurated ? [{ label: "View public page", icon: FiGlobe, onSelect: () => window.open(publicUrl(listing.share.path), "_blank", "noopener,noreferrer") }] : []),
        ...(isCurated && !listing.inConversation ? [{ label: "Mark in conversation", icon: FiMessageCircle, onSelect: () => markInConversation(listing.id) }] : []),
    ];

    return (
        <AdminPage
            stats={(
                <StatGrid columns={4}>
                    <StatCard label={isCurated ? "All curated" : "All listings"} value={activeCounts.ALL} icon={FiLayers} tone="info" />
                    <StatCard label="Pending" value={activeCounts.PENDING} icon={FiClock} tone="warning" />
                    <StatCard label="Approved" value={activeCounts.VERIFIED} icon={FiCheck} tone="success" />
                    <StatCard label="Rejected" value={activeCounts.REJECTED} icon={FiX} tone="danger" />
                </StatGrid>
            )}
            toolbar={(
                <AdminFilterBar
                    tabs={(
                        <div className={toolbarGroupClass}>
                            <Tabs value={query.view} onValueChange={(view) => navigate({ view: view as ListingView })} className="w-fit gap-0">
                                <TabsList aria-label="Listing type">
                                    <TabsTrigger value="STANDARD" count={counts.ALL}>Verified</TabsTrigger>
                                    <TabsTrigger value="CURATED" count={curatedCounts.ALL}>Curated</TabsTrigger>
                                </TabsList>
                            </Tabs>
                            <Tabs value={query.status} onValueChange={(status) => navigate({ status: status as ListingStatusFilter })} className="w-fit gap-0">
                                <TabsList aria-label="Listing status filters">
                                    {STATUS_OPTIONS.map((option) => (
                                        <TabsTrigger key={option.value} value={option.value} count={activeCounts[option.value]}>
                                            {option.label}
                                        </TabsTrigger>
                                    ))}
                                </TabsList>
                            </Tabs>
                        </div>
                    )}
                >
                    <div className="w-full sm:w-72">
                        <SearchInput
                            id="admin-listing-search"
                            aria-label="Search listings"
                            value={searchInput}
                            onChange={(event) => setSearchInput(event.target.value)}
                            onClear={() => setSearchInput("")}
                            placeholder="Search listings"
                            data-testid="admin-listing-search"
                        />
                    </div>
                    <div className="w-full sm:w-56">
                        <Combobox
                            id="admin-listing-city"
                            aria-label="Filter by city"
                            placeholder="All cities"
                            searchPlaceholder="Search cities"
                            options={cityChoices}
                            value={query.city}
                            onChange={(nextCity) => navigate({ city: nextCity })}
                            onClear={() => navigate({ city: "" })}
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
                                navigate({ search: "", city: "" });
                            }}
                        />
                    )}
                    {isCurated && (
                        <Button label="New curated" icon={FiPlus} href="/admin/dashboard/listings/curated" size="sm" fit />
                    )}
                </AdminFilterBar>
            )}
        >
            {listings.length === 0 && !isNavigating ? (
                <EmptyTable
                    icon={emptyIcon}
                    label={hasFilters ? `No ${noun} match these filters` : `No ${noun} in this view`}
                    description={
                        hasFilters
                            ? "Try another name or city, or clear the filters."
                            : query.status === "ALL"
                              ? emptyAll
                              : "Change the status filter to review another queue."
                    }
                />
            ) : (
                <Table
                    key={query.view}
                    footer={(
                        <TablePagination
                            page={page}
                            pageSize={pageSize}
                            total={total}
                            pageSizeOptions={[...ADMIN_PAGE_SIZES]}
                            onPageSizeChange={(newSize) => navigate({}, 1, newSize)}
                            label={noun}
                            hrefForPage={(nextPage, nextSize) => listingsHref(query, nextPage, nextSize || pageSize)}
                            onPageChange={(nextPage) => navigate({}, nextPage)}
                        />
                    )}
                >
                    <ListingsTableHeader view={query.view} sort={sort} onSort={(field) => setSort((current) => nextListingSort(current, field))} />
                    <TableBody>
                        {isNavigating ? (
                            <SkeletonRows count={Math.min(pageSize, total || skeletonRows)} />
                        ) : (
                            sortedListings.map((listing) => (
                                <Row
                                    key={listing.id}
                                    listing={listing}
                                    actions={(
                                        <RowActions
                                            ariaLabel={`Actions for ${listing.title}`}
                                            disabled={isMutating || review.isLoading}
                                            actions={listingActions(listing)}
                                        />
                                    )}
                                />
                            ))
                        )}
                    </TableBody>
                </Table>
            )}

            <ListingReviewModal
                listing={review.listing}
                isOpening={review.isOpening}
                onClose={review.closeReview}
                onRequestAction={setDecision}
                isMutating={isMutating || review.isLoading}
            />

            {reviewsFor && <ListingReviewsModal listing={reviewsFor} onClose={() => setReviewsFor(null)} />}

            {review.listing && decision && (
                <ListingDecisionModal
                    listing={review.listing}
                    decision={decision}
                    onClose={() => setDecision(null)}
                    onDecided={() => {
                        setDecision(null);
                        review.closeReview();
                        router.refresh();
                    }}
                />
            )}
        </AdminPage>
    );
}
