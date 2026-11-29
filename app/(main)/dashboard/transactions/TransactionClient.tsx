"use client";
import Link from "next/link";
import React from "react";

import { loadTransactionsPageAction } from "@/app/actions/dashboardListActions";
import TransactionHistory from "@/components/profile/ManagePayments/TransactionHistory";
import InfiniteListFooter from "@/components/ui/InfiniteListFooter";
import { useInfiniteList } from "@/hooks/useInfiniteList";
import { type ListPage, pageLoader } from "@/lib/infiniteList";
import { isOwner } from "@/lib/user/permissions";
import { Transaction } from "@/types/transaction";
import { SafeUser } from "@/types/user";

interface TransactionClientProps {
  currentUser: SafeUser | null;
  firstPage: ListPage<Transaction>;
}

const loadTransactionsPage = pageLoader(loadTransactionsPageAction);

const TransactionClient: React.FC<TransactionClientProps> = ({ currentUser, firstPage }) => {
  const transactions = useInfiniteList({ initial: firstPage, loadPage: loadTransactionsPage, followInitial: true });

  return (
    <div className="flex flex-col w-full gap-8">
      {currentUser && isOwner(currentUser.role) && (
        <div className="flex justify-end">
          <Link
            href="/dashboard/payments"
            className="rounded-full border border-neutral-200 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-neutral-100"
          >
            Go to Payment Details
          </Link>
        </div>
      )}
      <div>
        <TransactionHistory transactions={transactions.list.items} />
        <InfiniteListFooter sentinelRef={transactions.sentinelRef} status={transactions.status} onRetry={transactions.retry} noun="transactions" />
      </div>
    </div>
  );
};

export default TransactionClient;
