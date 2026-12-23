"use client";

import type { ReactNode } from "react";

import ManageTimings, { ManageTimingsSkeleton } from "@/components/property/ManageTimings";
import Heading from "@/components/ui/Heading";

function ManageTimingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-5 sm:gap-8">
      <Heading title="Manage studio availability" subtitle="Update your working hours manually" />
      {children}
    </div>
  );
}

export function ManageTimingsTabSkeleton() {
  return (
    <ManageTimingsLayout>
      <ManageTimingsSkeleton />
    </ManageTimingsLayout>
  );
}

interface ManageTimingsTabProps {
  listingId: string;
  operationalHours: { start?: string; end?: string };
  operationalDays: { start?: string; end?: string };
}

export default function ManageTimingsTab({ listingId, operationalHours, operationalDays }: ManageTimingsTabProps) {
  return (
    <ManageTimingsLayout>
      <ManageTimings
        listingId={listingId}
        defaultStartTime={operationalHours?.start ?? ""}
        defaultEndTime={operationalHours?.end ?? ""}
        defaultStartDay={operationalDays?.start ?? ""}
        defaultEndDay={operationalDays?.end ?? ""}
      />
    </ManageTimingsLayout>
  );
}
