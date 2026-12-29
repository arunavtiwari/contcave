import type { ReactNode } from "react";

import type { AdminListingReviewSummary } from "@/app/actions/listingActions";
import KycPill from "@/components/admin/listings/KycPill";
import { type ListingView, NAME_COLUMN_WIDTH } from "@/components/admin/listings/listingsView";
import Pill from "@/components/ui/Pill";
import StoredImage from "@/components/ui/StoredImage";
import { TableCell, TableRow } from "@/components/ui/Table";
import Tooltip from "@/components/ui/Tooltip";
import { listingStatusLabel, listingStatusVariant } from "@/lib/admin/listingStatus";
import { cn, formatINR, formatShortDate } from "@/lib/utils";

const HIGH_PRIORITY_ENQUIRIES = 3;

function outreachStatus(listing: AdminListingReviewSummary) {
    if (listing.inConversation) return { label: "In conversation", variant: "success" as const };
    if (listing.notifyReminderAt) return { label: "Reminder sent", variant: "info" as const };
    if (listing.notifyEmailSentAt) return { label: "Email sent", variant: "warning" as const };
    return { label: "Not sent", variant: "neutral" as const };
}

function NameCell({ listing, children }: { listing: AdminListingReviewSummary; children: ReactNode }) {
    return (
        <TableCell>
            <div className={cn("flex items-center gap-3", NAME_COLUMN_WIDTH)}>
                <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
                    <StoredImage
                        src={listing.imageSrc[0] || "/assets/listing-image-default.png"}
                        alt={listing.title}
                        fill
                        sizes="48px"
                        className="object-cover"
                    />
                </div>
                <div className="min-w-0">
                    <Tooltip content={listing.title}><div className="truncate text-sm font-semibold text-foreground">{listing.title}</div></Tooltip>
                    {children}
                </div>
            </div>
        </TableCell>
    );
}

const StatusCell = ({ listing }: { listing: AdminListingReviewSummary }) => (
    <TableCell className="text-center">
        <Pill label={listingStatusLabel(listing.status)} variant={listingStatusVariant(listing.status)} size="xs" />
    </TableCell>
);

type RowProps = { listing: AdminListingReviewSummary; actions: ReactNode };

function StandardListingRow({ listing, actions }: RowProps) {
    return (
        <TableRow>
            <NameCell listing={listing}>
                <div className="truncate text-xs text-muted-foreground">{listing.category} • {listing.locationValue}</div>
            </NameCell>
            <TableCell>
                <div className="min-w-52 space-y-1">
                    <div className="truncate text-sm font-medium text-foreground">{listing.user?.name || "Unknown host"}</div>
                    <div className="truncate text-xs text-muted-foreground">{listing.user?.email || "No email"}</div>
                    <KycPill verified={Boolean(listing.user?.is_verified)} size="xs" />
                </div>
            </TableCell>
            <StatusCell listing={listing} />
            <TableCell className="whitespace-nowrap text-right text-sm font-semibold text-foreground tabular-nums">
                {listing.price != null ? formatINR(listing.price) : "—"}
            </TableCell>
            <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                {formatShortDate(listing.createdAt)}
            </TableCell>
            <TableCell className="text-right">{actions}</TableCell>
        </TableRow>
    );
}

function CuratedListingRow({ listing, actions }: RowProps) {
    const outreach = outreachStatus(listing);
    const enquiries = listing.enquiryCount ?? 0;
    return (
        <TableRow>
            <NameCell listing={listing}>
                {enquiries >= HIGH_PRIORITY_ENQUIRIES && <Pill label="High priority" variant="destructive" size="xs" className="mt-1" />}
            </NameCell>
            <TableCell className="text-sm text-muted-foreground">{listing.locationValue}</TableCell>
            <TableCell className="text-right text-sm font-semibold text-foreground tabular-nums">{enquiries}</TableCell>
            <StatusCell listing={listing} />
            <TableCell className="text-center">
                <Pill label={outreach.label} variant={outreach.variant} size="xs" />
            </TableCell>
            <TableCell className="text-right">{actions}</TableCell>
        </TableRow>
    );
}

export const LISTING_ROWS: Record<ListingView, typeof StandardListingRow> = {
    STANDARD: StandardListingRow,
    CURATED: CuratedListingRow,
};
