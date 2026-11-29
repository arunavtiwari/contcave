import type { Metadata } from "next";
import { Suspense } from "react";

import BookingClient from "@/app/(main)/dashboard/bookings/BookingClient";
import getCurrentUser from "@/app/actions/getCurrentUser";
import BookingGridSkeleton from "@/components/listing/BookingGridSkeleton";
import EmptyState from "@/components/ui/EmptyState";
import { getBooking, getBookingsPage } from "@/lib/dashboard/lists";
import { BOOKING_DETAIL_PARAM } from "@/lib/reservation/links";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Bookings",
  description: "View and manage reservations you have made on ContCave.",
};

import Heading from "@/components/ui/Heading";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const BookingPage = ({ searchParams }: { searchParams: SearchParams }) => {
  return (
    <div className="space-y-8">
      <Heading title="My Bookings" subtitle="Spaces booked by you" />
      <Suspense fallback={<BookingGridSkeleton />}>
        <BookingContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
};

async function BookingContent({ searchParams }: { searchParams: SearchParams }) {
  const [currentUser, params] = await Promise.all([getCurrentUser(), searchParams]);

  if (!currentUser) {
    return <EmptyState title="Unauthorized" subtitle="Please login" />;
  }

  const linkedId = params[BOOKING_DETAIL_PARAM];
  const [firstPage, linkedReservation] = await Promise.all([
    getBookingsPage(currentUser.id),
    getBooking(currentUser.id, typeof linkedId === "string" ? linkedId : undefined),
  ]);

  if (firstPage.items.length === 0) {
    return (
      <EmptyState
        title="No bookings found"
        subtitle="Looks like you haven't booked for any space."
      />
    );
  }

  return <BookingClient firstPage={firstPage} currentUser={currentUser} linkedReservation={linkedReservation} />;
}

export default BookingPage;
