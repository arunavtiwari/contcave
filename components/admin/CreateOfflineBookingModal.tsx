"use client";

import { FiAlertCircle } from "react-icons/fi";

import BookingCreated from "@/components/admin/offline-booking/BookingCreated";
import CustomerSection from "@/components/admin/offline-booking/CustomerSection";
import PaymentSection from "@/components/admin/offline-booking/PaymentSection";
import PayoutSection from "@/components/admin/offline-booking/PayoutSection";
import ScheduleSection from "@/components/admin/offline-booking/ScheduleSection";
import StudioSection from "@/components/admin/offline-booking/StudioSection";
import { useOfflineBooking } from "@/components/admin/offline-booking/useOfflineBooking";
import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";

type Props = { isOpen: boolean; onClose: () => void };

export default function CreateOfflineBookingModal({ isOpen, onClose }: Props) {
  const booking = useOfflineBooking();
  const { created, isPending, serverError, payoutBreakdown } = booking;

  const handleClose = () => {
    if (created) booking.startOver();
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onCloseAction={handleClose}
      title={created ? "Booking created" : "Create booking"}
      customWidth="max-w-4xl"
      body={created ? (
        <BookingCreated created={created} v2={Boolean(booking.selectedStudio?.isV2)} onDone={handleClose} />
      ) : (
        <form id="create-offline-booking-form" onSubmit={booking.submit} className="space-y-6">
          {serverError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-danger-text">
              <FiAlertCircle className="mt-0.5 shrink-0" size={16} />
              <span>{serverError}</span>
            </div>
          )}

          <StudioSection booking={booking} />
          <CustomerSection booking={booking} />
          <ScheduleSection booking={booking} />
          <PaymentSection booking={booking} />
          <PayoutSection booking={booking} />

          <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
            <Button
              type="button"
              label="Cancel"
              outline
              onClick={handleClose}
              disabled={isPending}
            />
            <Button
              type="submit"
              label={isPending ? "Creating booking…" : "Create booking"}
              disabled={isPending || Boolean(payoutBreakdown?.blockedReason)}
            />
          </div>
        </form>
      )}
    />
  );
}
