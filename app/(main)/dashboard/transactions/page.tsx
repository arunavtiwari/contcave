import type { Metadata } from "next";
import { Suspense } from "react";
import { FiCreditCard } from "react-icons/fi";

import TransactionClient from "@/app/(main)/dashboard/transactions/TransactionClient";
import getCurrentUser from "@/app/actions/getCurrentUser";
import { TransactionHistorySkeleton } from "@/components/profile/ManagePayments/TransactionHistory";
import EmptyState from "@/components/ui/EmptyState";
import Heading from "@/components/ui/Heading";
import { getTransactionsPageFor } from "@/lib/dashboard/lists";
import { isOwner } from "@/lib/user/permissions";
import type { SafeUser } from "@/types/user";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Payments",
};

export default async function TransactionsPage() {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    return <EmptyState title="Unauthorized" subtitle="Please login" />;
  }

  const owner = isOwner(currentUser.role);

  return (
    <div className="space-y-8">
      <Heading
        title={owner ? "Transactions" : "Payments"}
        subtitle={owner ? "Your earnings and payouts" : "Payments for your bookings"}
      />
      <Suspense fallback={<TransactionHistorySkeleton showHeading={false} />}>
        <TransactionContent currentUser={currentUser} owner={owner} />
      </Suspense>
    </div>
  );
}

async function TransactionContent({ currentUser, owner }: { currentUser: SafeUser; owner: boolean }) {
  const firstPage = await getTransactionsPageFor(currentUser);

  if (firstPage.items.length === 0) {
    return (
      <EmptyState
        icon={FiCreditCard}
        title="No payments yet"
        subtitle={owner ? "Payments for bookings on your studios show here." : "Payments for your bookings show here."}
      />
    );
  }

  return <TransactionClient currentUser={currentUser} firstPage={firstPage} audience={owner ? "owner" : "customer"} />;
}
