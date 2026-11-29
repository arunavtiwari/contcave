import { type BookingDownload, monthlyDocumentDownloads, type OwnerMonthlyInvoice } from "@/lib/admin/bookingDownloads";
import { monthlyInvoiceTypeFor } from "@/lib/invoice/monthlyOwnerScope";

export type OwnerGstStatus = "registered" | "unregistered" | "mixed";

export const GST_STATUS_LABELS: Record<OwnerGstStatus, string> = {
    registered: "GST registered",
    unregistered: "Not GST registered",
    mixed: "GST registered part of month",
};

export type OwnerBooking<Row> = {
    ownerId: string;
    ownerName: string;
    listingId: string;
    amount: number;
    startDate: Date;
    gstOwnedBy: string | null;
    row: Row;
};

export type OwnerGroup<Row> = {
    ownerId: string;
    ownerName: string;
    studioCount: number;
    bookingCount: number;
    totalAmount: number;
    gstOwners: Array<string | null>;
    bookings: Row[];
};

export function groupBookingsByOwner<Row>(bookings: OwnerBooking<Row>[]): OwnerGroup<Row>[] {
    const byOwner = new Map<string, OwnerBooking<Row>[]>();
    for (const booking of bookings) byOwner.set(booking.ownerId, [...(byOwner.get(booking.ownerId) ?? []), booking]);

    return [...byOwner.entries()]
        .map(([ownerId, owned]) => {
            const sorted = [...owned].sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
            return {
                ownerId,
                ownerName: owned[0].ownerName,
                studioCount: new Set(owned.map((booking) => booking.listingId)).size,
                bookingCount: owned.length,
                totalAmount: owned.reduce((sum, booking) => sum + booking.amount, 0),
                gstOwners: owned.map((booking) => booking.gstOwnedBy),
                bookings: sorted.map((booking) => booking.row),
            };
        })
        .sort((a, b) => a.ownerName.localeCompare(b.ownerName, "en-IN", { sensitivity: "base" }) || a.ownerId.localeCompare(b.ownerId));
}

export function pageOwnerGroups<Group>(groups: Group[], page: number, pageSize: number) {
    const pageCount = Math.max(1, Math.ceil(groups.length / pageSize));
    const current = Math.min(Math.max(1, page), pageCount);
    return { page: current, groups: groups.slice((current - 1) * pageSize, current * pageSize) };
}

export function ownerGstStatus(gstOwners: Array<string | null>, profileHasGst: boolean): OwnerGstStatus {
    const known = gstOwners.filter((owner): owner is string => owner !== null);
    if (known.length === 0) return profileHasGst ? "registered" : "unregistered";
    const registered = known.filter((owner) => monthlyInvoiceTypeFor(owner) === "OWNER_MONTHLY_COMMISSION_INVOICE").length;
    if (registered === known.length) return "registered";
    return registered === 0 ? "unregistered" : "mixed";
}

export type MonthlyDocumentState = { documents: BookingDownload[]; pendingLabel: string | null };

export function monthlyDocumentState(invoices: OwnerMonthlyInvoice[], monthClosed: boolean): MonthlyDocumentState {
    const documents = monthlyDocumentDownloads(invoices);
    if (documents.length > 0) return { documents, pendingLabel: null };
    return { documents, pendingLabel: monthClosed ? "Not issued" : "Issued after month end" };
}
