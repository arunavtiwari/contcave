import { TransactionHistorySkeleton } from "@/components/profile/ManagePayments/TransactionHistory";
import Skeleton from "@/components/ui/Skeleton";

export default function TransactionsLoading() {
  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-1">
        <Skeleton className="h-9 w-48 rounded-lg" />
        <Skeleton className="h-6 w-60 rounded-md" />
      </div>
      <TransactionHistorySkeleton showHeading={false} />
    </div>
  );
}
