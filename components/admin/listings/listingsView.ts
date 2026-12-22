import type { AdminListingReviewSummary } from "@/app/actions/listingActions";
import type { ListingStatus } from "@/lib/admin/listingStatus";

export type ListingView = "STANDARD" | "CURATED";
export type ListingStatusFilter = "ALL" | ListingStatus;
export type ListingsQuery = { view: ListingView; status: ListingStatusFilter; search: string; city: string };

export function listingsHref({ view, status, search, city }: ListingsQuery, page: number, pageSize: number) {
    const params = new URLSearchParams({ view, status, page: String(page), pageSize: String(pageSize) });
    if (search) params.set("q", search);
    if (city) params.set("city", city);
    return `/admin/dashboard/listings?${params.toString()}`;
}

export type ListingSortField = "title" | "host" | "city" | "enquiries" | "status" | "price" | "createdAt";
export type ListingSort = { field: ListingSortField; direction: "asc" | "desc" } | null;

const byText = (a?: string | null, b?: string | null) => (a || "").localeCompare(b || "");

const COMPARE: Record<ListingSortField, (a: AdminListingReviewSummary, b: AdminListingReviewSummary) => number> = {
    title: (a, b) => byText(a.title, b.title),
    host: (a, b) => byText(a.user?.name, b.user?.name),
    city: (a, b) => byText(a.locationValue, b.locationValue),
    enquiries: (a, b) => (a.enquiryCount || 0) - (b.enquiryCount || 0),
    status: (a, b) => byText(a.status, b.status),
    price: (a, b) => (a.price || 0) - (b.price || 0),
    createdAt: (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
};

export function nextListingSort(sort: ListingSort, field: ListingSortField): ListingSort {
    if (sort?.field !== field) return { field, direction: "asc" };
    return sort.direction === "asc" ? { field, direction: "desc" } : null;
}

export function sortListings(listings: AdminListingReviewSummary[], view: ListingView, sort: ListingSort) {
    if (!sort || !LISTING_COLUMNS[view].some((column) => column.sort === sort.field)) return listings;
    const compare = COMPARE[sort.field];
    return [...listings].sort((a, b) => (sort.direction === "asc" ? compare(a, b) : -compare(a, b)));
}

type ListingColumn = { label: string; className?: string; sort?: ListingSortField };

export const NAME_COLUMN_WIDTH = "w-56 md:w-80";

export const LISTING_COLUMNS: Record<ListingView, ListingColumn[]> = {
    STANDARD: [
        { label: "Name", className: NAME_COLUMN_WIDTH, sort: "title" },
        { label: "Host", sort: "host" },
        { label: "Status", className: "text-center", sort: "status" },
        { label: "Price", className: "text-right", sort: "price" },
        { label: "Submitted", sort: "createdAt" },
        { label: "Actions", className: "text-right" },
    ],
    CURATED: [
        { label: "Name", className: NAME_COLUMN_WIDTH, sort: "title" },
        { label: "City", sort: "city" },
        { label: "Enquiries", className: "text-right", sort: "enquiries" },
        { label: "Status", className: "text-center", sort: "status" },
        { label: "Outreach status", className: "text-center" },
        { label: "Actions", className: "text-right" },
    ],
};
