"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import useUIStore from "@/hooks/useUIStore";
import type { Addon } from "@/types/addon";
import type { SafeAmenity } from "@/types/amenity";
import type { SafeUser } from "@/types/user";

const RentWizard = dynamic(() => import("./rent-steps/RentWizard"), { ssr: false });

interface RentModalProps {
  currentUser?: SafeUser | null;
  predefinedAmenities?: SafeAmenity[];
  predefinedAddons?: Addon[];
}

export default function RentModal(props: RentModalProps) {
  const isOpen = useUIStore((state) => state.modals.rent);
  const [hasOpened, setHasOpened] = useState(isOpen);

  if (isOpen && !hasOpened) setHasOpened(true);

  return hasOpened ? <RentWizard key={props.currentUser?.id} {...props} /> : null;
}
