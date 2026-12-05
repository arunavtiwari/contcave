"use client";

import { useMemo, useState } from "react";

import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import IconList, { ICON_LIST_PREVIEW } from "@/components/ui/IconList";
import { amenityIcon } from "@/constants/amenities";
import { tidyLabel, toSentenceCase } from "@/lib/strings";

interface AmenityProp {
  id: string;
  name: string;
  icon?: string | null;
  createdAt: string;
}

type Props = {
  amenities?: string[];
  definedAmenities?: AmenityProp[];
  customAmenities?: string[];
};

const normalize = (name: string) => name.trim().toLowerCase();

function Offers({ amenities, definedAmenities, customAmenities }: Props) {
  const items = useMemo(() => {
    const defined = (definedAmenities ?? [])
      .filter((item) => amenities?.includes(item.id))
      .map((item) => item.name.trim());
    const custom = (customAmenities ?? []).map(tidyLabel).filter(Boolean);
    return [...defined, ...custom].filter(
      (name, index, all) => all.findIndex((other) => normalize(other) === normalize(name)) === index
    );
  }, [amenities, definedAmenities, customAmenities]);

  const [showAll, setShowAll] = useState(false);
  const listItems = items.map((name) => ({ key: name, icon: amenityIcon(name), label: toSentenceCase(name) }));

  return (
    <div className="space-y-6">
      <Heading as="h2" title="What this space offers" variant="h5" />
      <IconList items={listItems.slice(0, ICON_LIST_PREVIEW)} />
      {listItems.length > ICON_LIST_PREVIEW && (
        <Button variant="link" size="sm" label={`Show all ${listItems.length} amenities`} onClick={() => setShowAll(true)} />
      )}
      <Modal
        isOpen={showAll}
        onCloseAction={() => setShowAll(false)}
        title="What this space offers"
        customWidth="max-w-2xl"
        body={<IconList items={listItems} />}
      />
    </div>
  );
}

export default Offers;
