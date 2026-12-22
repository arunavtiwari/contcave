"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

import { type AdminBookingDetail, type AdminBookingRow, getAdminBookingDetailAction } from "@/app/actions/adminBookingActions";

export function useBookingDetail() {
  const [selectedBooking, setSelectedBooking] = useState<AdminBookingRow | null>(null);
  const [bookingDetail, setBookingDetail] = useState<AdminBookingDetail | null>(null);
  const openBookingIdRef = useRef<string | null>(null);

  const openBookingDetail = useCallback(async (booking: AdminBookingRow) => {
    openBookingIdRef.current = booking.id;
    setSelectedBooking(booking);
    setBookingDetail(null);

    const res = await getAdminBookingDetailAction({ reservationId: booking.id }).catch(() => null);
    if (openBookingIdRef.current !== booking.id) return;

    if (!res?.success || !res.data) {
      toast.error(res?.error || "Failed to load booking details");
      openBookingIdRef.current = null;
      setSelectedBooking(null);
      return;
    }

    setBookingDetail(res.data);
  }, []);

  const closeBookingDetail = useCallback(() => {
    openBookingIdRef.current = null;
    setSelectedBooking(null);
    setBookingDetail(null);
  }, []);

  return { selectedBooking, bookingDetail, openBookingDetail, closeBookingDetail };
}
