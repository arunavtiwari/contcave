"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { signIn } from "next-auth/react";
import React from "react";

import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";

const Calendar = dynamic(() => import("@/components/property/Calendar"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-screen">
      Loading calendar...
    </div>
  ),
});

interface SyncCalendarTabProps {
  isCalendarConnected: boolean;
  operationalDays: { start?: string; end?: string };
  listingId: string;
}

const SyncCalendarTab: React.FC<SyncCalendarTabProps> = ({
  isCalendarConnected,
  operationalDays,
  listingId,
}) => {
  return (
    <div className="flex flex-col gap-5 sm:gap-8 items-center">
      <div className="flex justify-between w-full items-center max-md:flex-col max-md:items-stretch max-md:gap-4">
        <Heading
          title="Connect your Google Calendar"
          subtitle="Sync offline and ContCave bookings to keep your availability up to date—automatically"
        />
        {!isCalendarConnected && (
          <Button
            onClick={() => signIn("google-calendar")}
            fit
            className="px-15 h-fit py-2 max-md:w-full max-md:px-6 max-md:rounded-full"
          >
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
        )}
      </div>

      <Calendar
        operationalStart={operationalDays?.start ?? ""}
        operationalEnd={operationalDays?.end ?? ""}
        listingId={listingId}
        googleCalendarConnected={isCalendarConnected}
      />
    </div>
  );
};

export default SyncCalendarTab;
