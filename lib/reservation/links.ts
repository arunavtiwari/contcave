export const BOOKING_DETAIL_PARAM = "booking";

export const bookingDetailPath = (reservationId: string, viewerIsHost: boolean) =>
  `${viewerIsHost ? "/dashboard/reservations" : "/dashboard/bookings"}?${BOOKING_DETAIL_PARAM}=${reservationId}`;
