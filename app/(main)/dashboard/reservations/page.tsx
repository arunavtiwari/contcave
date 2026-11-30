import type { Metadata } from "next";

import ReservationsClient from "@/app/(main)/dashboard/reservations/ReservationsClient";
import getCurrentUser from "@/app/actions/getCurrentUser";
import EmptyState from "@/components/ui/EmptyState";
import { getHostReservation, getHostReservationsPage } from "@/lib/dashboard/lists";
import { BOOKING_DETAIL_PARAM } from "@/lib/reservation/links";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Customer Reservations",
  description: "Track and manage upcoming reservations across your ContCave listings.",
};

import { Suspense } from "react";

import BookingGridSkeleton from "@/components/listing/BookingGridSkeleton";
import Heading from "@/components/ui/Heading";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const ReservationsPage = ({ searchParams }: { searchParams: SearchParams }) => {
  return (
    <div className="space-y-8">
      <Heading title="Customer reservations" subtitle="Bookings on your properties" />
      <Suspense fallback={<BookingGridSkeleton />}>
        <ReservationsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
};

async function ReservationsContent({ searchParams }: { searchParams: SearchParams }) {
  const [currentUser, params] = await Promise.all([getCurrentUser(), searchParams]);

  if (!currentUser) {
    return <EmptyState title="Unauthorized" subtitle="Please login" />;
  }

  const linkedId = params[BOOKING_DETAIL_PARAM];
  const [firstPage, linkedReservation] = await Promise.all([
    getHostReservationsPage(currentUser.id),
    getHostReservation(currentUser.id, typeof linkedId === "string" ? linkedId : undefined),
  ]);

  if (firstPage.items.length === 0) {
    return (
      <EmptyState
        title="No reservations found"
        subtitle="Looks like you have no reservations on your properties."
      />
    );
  }

  return <ReservationsClient firstPage={firstPage} currentUser={currentUser} linkedReservation={linkedReservation} />;
}

export default ReservationsPage;
