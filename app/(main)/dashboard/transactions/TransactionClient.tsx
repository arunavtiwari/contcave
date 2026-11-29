"use client";
import Link from "next/link";
import React from "react";

import { loadTransactionsPageAction } from "@/app/actions/dashboardListActions";
import TransactionHistory, { type TransactionAudience } from "@/components/profile/ManagePayments/TransactionHistory";
import InfiniteListFooter from "@/components/ui/InfiniteListFooter";
import { useInfiniteList } from "@/hooks/useInfiniteList";
import { type ListPage, pageLoader } from "@/lib/infiniteList";
import { Transaction } from "@/types/transaction";
import { SafeUser } from "@/types/user";

interface TransactionClientProps {
  currentUser: SafeUser | null;
  firstPage: ListPage<Transaction>;
  audience: TransactionAudience;
}

const loadTransactionsPage = pageLoader(loadTransactionsPageAction);

const TransactionClient: React.FC<TransactionClientProps> = ({ currentUser, firstPage, audience }) => {
  const transactions = useInfiniteList({ initial: firstPage, loadPage: loadTransactionsPage, followInitial: true });

  return (
    <div className="flex flex-col w-full gap-8">
      {currentUser && audience === "owner" && (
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
        <TransactionHistory transactions={transactions.list.items} audience={audience} showHeading={false} />
        <InfiniteListFooter sentinelRef={transactions.sentinelRef} status={transactions.status} onRetry={transactions.retry} noun="payments" />
      </div>
    </div>
  );
};

export default TransactionClient;
