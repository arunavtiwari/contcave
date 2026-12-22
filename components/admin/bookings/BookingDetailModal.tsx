"use client";

import type { AdminBookingDetail, AdminBookingRow } from "@/app/actions/adminBookingActions";
import BookingComposition from "@/components/admin/bookings/BookingComposition";
import { asRecord, formatDateTimeRange, gstModelLabel, gstModelVariant } from "@/components/admin/bookings/bookingDetailFormat";
import BookingDetailSkeleton from "@/components/admin/bookings/BookingDetailSkeleton";
import BookingVouchers from "@/components/admin/bookings/BookingVouchers";
import CancelOrRefund from "@/components/admin/bookings/CancelOrRefund";
import PaymentCard from "@/components/admin/bookings/PaymentCard";
import { bookingStatus, CompactPill, MutedDash } from "@/components/admin/bookings/shared";
import PayoutBreakdownTable from "@/components/admin/PayoutBreakdownTable";
import Modal from "@/components/modals/Modal";
import { DetailItem, DetailLabel, DetailSection } from "@/components/ui/DetailList";
import { PLATFORM_COMMISSION_PERCENT } from "@/constants/gst";
import { readPayoutBreakdown } from "@/lib/payout/breakdown";
import { formatINR } from "@/lib/utils";

export default function BookingDetailModal({
  booking,
  detail,
  onClose,
  onChanged,
}: {
  booking: AdminBookingRow | null;
  detail: AdminBookingDetail | null;
  onClose: () => void;
  onChanged?: () => void;
}) {
  if (!booking) return null;

  if (!detail) {
    return (
      <Modal
        isOpen
        onCloseAction={onClose}
        title="Booking details"
        customWidth="max-w-5xl"
        customHeight="h-auto max-h-[92dvh]"
        body={<BookingDetailSkeleton booking={booking} />}
      />
    );
  }

  const pricingSnapshot = asRecord(detail.pricingSnapshot);
  const hasPricingSnapshot = Object.keys(pricingSnapshot).length > 0;
  const payoutBreakdown = readPayoutBreakdown(pricingSnapshot.payoutBreakdown);
  const status = bookingStatus(booking);

  return (
    <Modal
      isOpen={Boolean(booking)}
      onCloseAction={onClose}
      title="Booking details"
      customWidth="max-w-5xl"
      customHeight="h-auto max-h-[92dvh]"
      body={
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-4 md:flex-row md:items-start md:justify-between">
            <div className="min-w-0">
              <div className="font-mono text-xs text-muted-foreground">{booking.bookingId}</div>
              <div className="mt-1 truncate text-lg font-semibold text-foreground">{booking.studioName}</div>
              <div className="mt-1 text-sm text-muted-foreground">{formatDateTimeRange(booking)}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              <CompactPill label={status.label} variant={status.variant} />
              <CompactPill label={gstModelLabel(detail.gstModel)} variant={gstModelVariant(detail.gstModel)} />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <DetailSection title="Parties & studio location">
              <div className="grid gap-3 sm:grid-cols-2">
                <DetailItem label="Customer" value={booking.customerName} />
                <DetailItem label="Studio host / owner" value={booking.ownerName} />
                <DetailItem label="Studio name" value={booking.studioName} />
                <DetailItem
                  label="Studio location"
                  value={`${detail.listing.locationValue}${detail.listing.propertyStateCode ? ` (${detail.listing.propertyStateCode})` : ""}`}
                />
              </div>
            </DetailSection>

            <DetailSection title="Payment & invoicing">
              <div className="grid gap-3 sm:grid-cols-2">
                <DetailItem label="Booking value" value={formatINR(booking.amount)} />
                <DetailItem label="Total collected" value={<span className="font-semibold text-foreground">{formatINR(detail.totalCollected)}</span>} />
              </div>
              <div className="mt-3 space-y-2">
                {detail.payments.length > 0 ? detail.payments.map((payment) => (
                  <PaymentCard key={payment.id} payment={payment} />
                )) : (
                  <div className="text-sm text-muted-foreground">No successful payments yet.</div>
                )}
              </div>
            </DetailSection>
          </div>

          <DetailSection title="Tax & GST information">
            <div className="grid gap-3 sm:grid-cols-3">
              <DetailItem
                label="GST model"
                value={
                  <div className="flex items-center gap-2">
                    <CompactPill label={gstModelLabel(detail.gstModel)} variant={gstModelVariant(detail.gstModel)} />
                    <span className="text-xs text-muted-foreground">
                      {detail.gstModel === "GST_STUDIO_AGENT" ? `Agent (${PLATFORM_COMMISSION_PERCENT}% commission)` : "Principal (Non-GST)"}
                    </span>
                  </div>
                }
              />
              <DetailItem label="Registered tax entity" value={detail.gstOwner || "ContCave Marketplace / Standard"} />
              <DetailItem label="Billing company" value={detail.billingCompany || <MutedDash title="No company provided" />} />
              <DetailItem label="Billing GSTIN" value={detail.billingGstin || <MutedDash title="No GSTIN provided" />} />
              <div className="sm:col-span-2">
                <DetailItem label="Billing address" value={detail.billingAddress || <MutedDash title="No billing address provided" />} />
              </div>
            </div>
          </DetailSection>

          <BookingVouchers detail={detail} />

          {onChanged ? <CancelOrRefund reservationId={booking.id} detail={detail} onChanged={onChanged} /> : null}

          {payoutBreakdown ? (
            <DetailSection title="Payout breakdown">
              <PayoutBreakdownTable breakdown={payoutBreakdown} v2={detail.v2} />
            </DetailSection>
          ) : null}

          <BookingComposition detail={detail} />

          <div className="grid gap-4">
            <DetailSection title="Operational notes & pricing snapshot">
              <div className="grid gap-3">
                {detail.rejectReason ? <DetailItem label="Reject reason" value={detail.rejectReason} /> : null}
                {hasPricingSnapshot ? (
                  <div>
                    <DetailLabel>Pricing snapshot</DetailLabel>
                    <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-muted p-3 text-xs text-foreground">
                      {JSON.stringify(pricingSnapshot, null, 2)}
                    </pre>
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">No additional operational notes.</div>
                )}
              </div>
            </DetailSection>
          </div>
        </div>
      }
    />
  );
}
