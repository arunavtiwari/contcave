"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { signIn } from "next-auth/react";
import type { ReactNode } from "react";

import type { CalendarProps } from "@/components/property/Calendar";
import CalendarSkeleton from "@/components/property/CalendarSkeleton";
import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import Skeleton from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";

const Calendar = dynamic(() => import("@/components/property/Calendar"), {
  ssr: false,
  loading: CalendarSkeleton,
});

const CONNECT_BUTTON_SIZE = "h-12 w-full max-md:rounded-full md:w-78";

function SyncCalendarLayout({ action, children }: { action: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-5 sm:gap-8 items-center">
      <div className="flex justify-between w-full items-center max-md:flex-col max-md:items-stretch max-md:gap-4">
        <Heading
          title="Connect your Google Calendar"
          subtitle="Sync offline and ContCave bookings to keep your availability up to date—automatically"
        />
        {action}
      </div>
      {children}
    </div>
  );
}

/** The dashboard layout sets `data-calendar-connected`, because a route's loading state gets no data of its own. */
export function SyncCalendarTabSkeleton() {
  return (
    <SyncCalendarLayout action={<Skeleton className={cn(CONNECT_BUTTON_SIZE, "in-data-calendar-connected:hidden")} />}>
      <CalendarSkeleton />
    </SyncCalendarLayout>
  );
}

interface SyncCalendarTabProps {
  isCalendarConnected: boolean;
  operationalDays: { start?: string; end?: string };
  events: CalendarProps["events"];
}

export default function SyncCalendarTab({ isCalendarConnected, operationalDays, events }: SyncCalendarTabProps) {
  const connectButton = !isCalendarConnected && (
    <Button onClick={() => signIn("google-calendar")} fit className={CONNECT_BUTTON_SIZE}>
      <div className="flex gap-4 items-center">
        <Image
          src="/images/icons/google_calendar.png"
          alt="Google Calendar"
          width={30}
          height={30}
          className="bg-background rounded-xl"
        />
        Sync Google Calendar
      </div>
    </Button>
  );

  return (
    <SyncCalendarLayout action={connectButton}>
      <Calendar
        operationalStart={operationalDays.start ?? ""}
        operationalEnd={operationalDays.end ?? ""}
        events={events}
      />
    </SyncCalendarLayout>
  );
}
