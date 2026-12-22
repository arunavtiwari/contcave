import { useEffect, useState } from "react";
import { toast } from "sonner";

import { getAdminStudiosForOfflineBookingAction } from "@/app/actions/adminBookingActions";
import type { AdminStudioSummary } from "@/lib/admin/offlineBooking";

let studioCache: AdminStudioSummary[] | null = null;

export function resetOfflineStudioCache() {
  studioCache = null;
}

export function useOfflineStudios() {
  const [studios, setStudios] = useState<AdminStudioSummary[]>(studioCache ?? []);
  const [isLoadingStudios, setIsLoadingStudios] = useState(!studioCache);

  useEffect(() => {
    if (studioCache) return;
    let active = true;

    getAdminStudiosForOfflineBookingAction({})
      .then((res) => {
        if (!res.success || !res.data) throw new Error(res.error);
        if (res.data.length > 0) studioCache = res.data;
        if (active) setStudios(res.data);
      })
      .catch((error) => {
        console.error("Failed to load studios for offline booking:", error);
        if (active) toast.error("Couldn't load the studios");
      })
      .finally(() => {
        if (active) setIsLoadingStudios(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return { studios, isLoadingStudios };
}
