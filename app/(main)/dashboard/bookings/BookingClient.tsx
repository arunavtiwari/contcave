"use client";

declare const window: { open(url: string, target?: string): void };

import { useRouter } from "next/navigation";
import React, { useCallback, useState } from "react";
import { toast } from "sonner";

import { loadBookingsPageAction } from "@/app/actions/dashboardListActions";
import {
  cancelBookingAction,
  createChargePaymentLinkAction,
  createExtensionPaymentLinkAction,
  deleteReservationAction,
  getCancellationQuoteAction,
} from "@/app/actions/reservationActions";
import ListingCard from "@/components/listing/ListingCard";
import CancelBookingModal from "@/components/modals/CancelBookingModal";
import Modal from "@/components/modals/Modal";
import ReservationDetailModal from "@/components/modals/ReservationDetailModal";
import Button from "@/components/ui/Button";
import InfiniteListFooter from "@/components/ui/InfiniteListFooter";
import { useInfiniteList } from "@/hooks/useInfiniteList";
import { useReservationDetail } from "@/hooks/useReservationDetail";
import { type ListPage, pageLoader } from "@/lib/infiniteList";
import { SafeReservation } from "@/types/reservation";
import { SafeUser } from "@/types/user";

type Props = {
  firstPage: ListPage<SafeReservation>;
  currentUser?: SafeUser | null;
  linkedReservation: SafeReservation | null;
};

const loadBookingsPage = pageLoader(loadBookingsPageAction);

function BookingClient({ firstPage, currentUser, linkedReservation }: Props) {
  const router = useRouter();
  const bookings = useInfiniteList({ initial: firstPage, loadPage: loadBookingsPage, followInitial: true });
  const reservations = bookings.list.items;
  const [deletingId, setDeletingId] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [cancellingId, setCancellingId] = useState("");
  const bookingDetail = useReservationDetail(linkedReservation);

  const resetModal = useCallback(() => setSelectedId(""), []);
  const handleDeleteModal = useCallback((id: string) => setSelectedId(id), []);
  const handleCancelBooking = useCallback((reservation: SafeReservation) => setCancellingId(reservation.id), []);
  const loadCancellationQuote = useCallback(() => getCancellationQuoteAction({ reservationId: cancellingId, kind: "CUSTOMER" }), [cancellingId]);

  const onChat = useCallback((id: string) => {
    window.open(`/dashboard/chat/${id}`, "_blank");
  }, []);

  const openExtensionPayment = useCallback(async (extensionRequestId: string) => {
    const res = await createExtensionPaymentLinkAction({ extensionRequestId });
    if (res.success && res.data?.paymentUrl) window.open(res.data.paymentUrl, "_self");
    else toast.error(res.error || "Unable to open payment link");
  }, []);

  const openChargePayment = useCallback(async (additionalChargeId: string) => {
    const res = await createChargePaymentLinkAction({ additionalChargeId });
    if (res.success && res.data?.paymentUrl) window.open(res.data.paymentUrl, "_self");
    else toast.error(res.error || "Unable to open payment link");
  }, []);

  const handleConfirmDelete = useCallback(() => {
    if (!selectedId) return toast.error("No reservation selected.");
    setDeletingId(selectedId);
    deleteReservationAction({ reservationId: selectedId })
      .then((res: { success?: boolean; error?: string }) => {
        if (res.success) {
          toast.info("Reservation deleted", { id: "Reservation_Deleted" });
          router.refresh();
        } else toast.error(res.error || "Something went wrong deleting the reservation.", { id: "Reservation_Error_1" });
      })
      .catch((error: unknown) => {
        const msg = error instanceof Error ? error.message : "Something went wrong deleting the reservation.";
        toast.error(msg, { id: "Reservation_Error_1" });
      })
      .finally(() => {
        setDeletingId("");
        resetModal();
      });
  }, [selectedId, router, resetModal]);

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
        {reservations.map((reservation) => (
          <div key={reservation.id} className="space-y-3">
            {(reservation.pendingExtensions?.length || 0) > 0 && (
              <Button variant="outline" className="h-auto min-h-11 justify-start rounded-lg border-warning/30 bg-warning/10 px-3 py-2 text-left hover:bg-warning/20" onClick={() => openExtensionPayment(reservation.pendingExtensions![0].id)}>
                Pending extension payment: Rs. {reservation.pendingExtensions![0].extraAmount}
              </Button>
            )}
            {(reservation.pendingCharges?.length || 0) > 0 && (
              <Button variant="outline" className="h-auto min-h-11 justify-start rounded-lg border-warning/30 bg-warning/10 px-3 py-2 text-left hover:bg-warning/20" onClick={() => openChargePayment(reservation.pendingCharges![0].id)}>
                Pending {reservation.pendingCharges![0].type === "DAMAGE" ? "damage" : "service"} charge: Rs. {reservation.pendingCharges![0].totalAmount}
              </Button>
            )}
            <ListingCard data={reservation.listing} reservation={reservation} actionId={reservation.id} onCancelBooking={handleCancelBooking} onChat={onChat} onDelete={handleDeleteModal} onShowInfo={bookingDetail.show} disabled={deletingId === reservation.id} currentUser={currentUser} allowScale={false} isHost={false} />
          </div>
        ))}
      </div>
      <InfiniteListFooter sentinelRef={bookings.sentinelRef} status={bookings.status} onRetry={bookings.retry} noun="bookings" />

      <ReservationDetailModal isOpen={bookingDetail.isOpen} onCloseAction={bookingDetail.close} reservation={bookingDetail.reservation} />

      {selectedId && (
        <Modal isOpen onCloseAction={() => !deletingId && resetModal()} onSubmitAction={handleConfirmDelete} title="Delete reservation" body={<p className="text-center">Are you sure you want to delete this reservation?</p>} actionLabel="Delete reservation" />
      )}

      {cancellingId && (
        <CancelBookingModal
          loadQuote={loadCancellationQuote}
          confirm={() => cancelBookingAction({ reservationId: cancellingId, kind: "CUSTOMER" })}
          onClose={() => setCancellingId("")}
          onCancelled={() => { setCancellingId(""); router.refresh(); }}
        />
      )}
    </>
  );
}

export default BookingClient;
