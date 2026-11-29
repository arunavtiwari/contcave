"use client";

import { usePathname } from "next/navigation";
import { useCallback, useState } from "react";

import type { SafeReservation } from "@/types/reservation";

export function useReservationDetail(linkedReservation: SafeReservation | null) {
  const pathname = usePathname();
  const [reservation, setReservation] = useState(linkedReservation);
  const [isOpen, setOpen] = useState(Boolean(linkedReservation));

  const show = useCallback((next: SafeReservation) => {
    setReservation(next);
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    if (linkedReservation) window.history.replaceState(null, "", pathname);
  }, [linkedReservation, pathname]);

  return { reservation, isOpen, show, close };
}
