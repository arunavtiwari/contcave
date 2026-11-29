import type { Metadata } from "next";
import { Suspense } from "react";

import BookingClient from "@/app/(main)/dashboard/bookings/BookingClient";
import getCurrentUser from "@/app/actions/getCurrentUser";
import BookingGridSkeleton from "@/components/listing/BookingGridSkeleton";
import EmptyState from "@/components/ui/EmptyState";
import { getBookingsPage } from "@/lib/dashboard/lists";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Bookings",
  description: "View and manage reservations you have made on ContCave.",
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
};

import Heading from "@/components/ui/Heading";

const BookingPage = () => {
  return (
    <div className="space-y-8">
      <Heading title="My Bookings" subtitle="Spaces booked by you" />
      <Suspense fallback={<BookingGridSkeleton />}>
        <BookingContent />
      </Suspense>
    </div>
  );
};

async function BookingContent() {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    return <EmptyState title="Unauthorized" subtitle="Please login" />;
  }

  const firstPage = await getBookingsPage(currentUser.id);

  if (firstPage.items.length === 0) {
    return (
      <EmptyState
        title="No bookings found"
        subtitle="Looks like you haven't booked for any space."
      />
    );
  }

  return <BookingClient firstPage={firstPage} currentUser={currentUser} />;
}

export default BookingPage;
