"use client";

import StudioActions from "@/components/listing/StudioActions";
import Heading from "@/components/ui/Heading";
import useCities from "@/hooks/useCities";
import { cityWithState } from "@/lib/listing/cityPaths";
import type { SafeUser } from "@/types/user";

type Props = {
  id: string;
  title: string;
  locationValue: string;
  locality?: string | null;
  path: string;
  image?: string;
  currentUser?: SafeUser | null;
};

export function useStudioLocation(locationValue: string, locality?: string | null) {
  const cityData = useCities().getByValue(locationValue);
  return locality ?? (cityData ? cityWithState(cityData.name, cityData.state) : locationValue);
}

export default function ListingTitle({ id, title, locationValue, locality, path, image, currentUser }: Props) {
  const location = useStudioLocation(locationValue, locality);

  return (
    <div className="flex items-start justify-between gap-4">
      <Heading variant="h5" as="h1" title={title} subtitle={location} />
      <div className="hidden shrink-0 md:block">
        <StudioActions variant="inline" id={id} title={title} location={location} path={path} image={image} currentUser={currentUser} />
      </div>
    </div>
  );
}
