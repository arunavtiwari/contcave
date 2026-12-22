import { useEffect, useState } from "react";

import type { ListingAvailability } from "@/types/reservation";

const NO_AVAILABILITY: ListingAvailability = { reservations: [], dayStatuses: [], googleCalendarEvents: [] };

export function useAvailability(promise: Promise<ListingAvailability>) {
  const [availability, setAvailability] = useState<ListingAvailability | null>(null);

  useEffect(() => {
    let current = true;
    promise.then(
      (value) => {
        if (current) setAvailability(value);
      },
      () => {
        if (current) setAvailability(NO_AVAILABILITY);
      }
    );
    return () => {
      current = false;
    };
  }, [promise]);

  return { ...(availability ?? NO_AVAILABILITY), isLoading: !availability };
}
