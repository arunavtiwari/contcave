import type { AdditionalChargeStatus, Prisma, Reservation } from "@prisma/client";

import type { BookingDownload } from "@/lib/admin/bookingDownloads";
import type { safeListing } from "@/types/listing";

export type PublicReservationSlot = {
    startDate: string;
    startTime: string;
    endTime: string;
    setIds: string[];
};

export type PublicDayStatus = {
    date: string;
    listingActive: boolean;
    startTime: string;
    endTime: string;
};

export type CalendarBusyEvent = {
    start?: { date?: string | null; dateTime?: string | null };
    end?: { date?: string | null; dateTime?: string | null };
};

export type ListingAvailability = {
    reservations: PublicReservationSlot[];
    dayStatuses: PublicDayStatus[];
    googleCalendarEvents: CalendarBusyEvent[];
};

export type SafeReservation = Omit<
    Reservation,
    | "createdAt"
    | "startDate"
    | "listing"
    | "markedForDeletionAt"
    | "hiddenByGuestAt"
    | "hiddenByOwnerAt"
    | "pricingSnapshot"
    | "checkedInAt"
    | "completedAt"
    | "noShowAt"
    | "refundRecordedAt"
    | "cancelledAt"
    | "billingDetailId"
    | "billingSnapshot"
    | "extensionNudgeSentAt"
    | "reminderSent"
    | "reviewReminderSentAt"
    | "reviewReminderClaimedAt"
    | "reviewReminderAttempts"
    | "unreadCountOwner"
    | "unreadCountGuest"
    | "lastMessageText"
    | "lastMessageAt"
    | "updatedAt"
    | "cancellationOpenedAt"
    | "cancellationTask"
    | "cancellationNoticeClaimedAt"
    | "cancellationNotifiedAt"
> & {
    createdAt: string;
    startDate: string;
    startTime: string;
    endTime: string;
    listing: safeListing;
    guestName?: string | null;
    markedForDeletionAt: string | null;
    rejectReason?: string | null;
    setIds?: string[];
    includedSetId?: string | null;
    setPackageId?: string | null;
    bookedSets?: Array<{
        id: string;
        name: string;
        description?: string | null;
        price: number;
    }>;
    bookingAmenities?: string[];
    pricingSnapshot?: Prisma.JsonValue | null;
    totalPriceInt?: number | null;
    status: Reservation["status"];
    checkedInAt?: string | null;
    completedAt?: string | null;
    noShowAt?: string | null;
    refundAmount?: number | null;
    refundRecordedAt?: string | null;
    refundNote?: string | null;
    cancelledAt?: string | null;
    pendingExtensionCount?: number;
    pendingChargeCount?: number;
    pendingCharges?: Array<{
        id: string;
        type: "SERVICE" | "DAMAGE";
        items?: Prisma.JsonValue;
        totalAmount: number;
        status: string;
        note?: string | null;
    }>;
    damageClaims?: Array<{
        id: string;
        totalAmount: number;
        status: AdditionalChargeStatus;
        rejectedReason: string | null;
    }>;
    pendingExtensions?: Array<{
        id: string;
        durationMinutes: number;
        extraAmount: number;
        status: string;
        requestedEndTime: string;
    }>;
    documents?: BookingDownload[];
};

export type ReservationResult = {
    reservationId: string;
    bookingId: string;
    created?: boolean;
};

export interface ReservationMetadata {
    startDate: string;
    startTime: string;
    endTime: string;
    setIds: string[];
    selectedAddons?: Prisma.JsonValue | string;
    pricingSnapshot?: Prisma.JsonValue | string;
    billingDetailId?: string | null;
    billingSnapshot?: Prisma.JsonValue | string | null;
    setPackageId?: string | null;
    pax?: number | null;
    shootType?: string | null;
    cancellationFeePercent?: number;
}
