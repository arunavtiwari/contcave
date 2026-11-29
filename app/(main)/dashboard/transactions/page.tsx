import type { Metadata } from "next";

import TransactionClient from "@/app/(main)/dashboard/transactions/TransactionClient";
import getCurrentUser from "@/app/actions/getCurrentUser";
import EmptyState from "@/components/ui/EmptyState";
import { getOwnerTransactionsPage } from "@/lib/dashboard/lists";
import { isOwner } from "@/lib/user/permissions";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Transactions",
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
};

import { Suspense } from "react";

import BookingGridSkeleton from "@/components/listing/BookingGridSkeleton";
import Heading from "@/components/ui/Heading";

const ProfileTransaction = () => {
  return (
    <div className="space-y-8">
      <Heading title="Transactions" subtitle="Your earnings and payouts" />
      <Suspense fallback={<BookingGridSkeleton />}>
        <TransactionContent />
      </Suspense>
    </div>
  );
};

async function TransactionContent() {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    return (
      <EmptyState title="Unauthorized" subtitle="Please login" />
    );
  }

  if (!isOwner(currentUser.role)) {
    return (
      <EmptyState title="Owners only" subtitle="Transaction history is available for owner accounts." />
    );
  }

  const firstPage = await getOwnerTransactionsPage(currentUser.id);

  return <TransactionClient currentUser={currentUser} firstPage={firstPage} />;
}

export default ProfileTransaction;
