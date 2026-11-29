import { LuBuilding2, LuCar, LuTruck } from "react-icons/lu";

import Heading from "@/components/ui/Heading";
import IconList, { type IconListItem } from "@/components/ui/IconList";
import { floorLabel, type ListingAccess, PARKING_LABELS, type ParkingType } from "@/lib/listing/equipment";
import { tidyLabel } from "@/lib/strings";

const LIFT_LABELS: Record<string, string> = {
    none: "no lift",
    passenger: "passenger lift",
    goods: "goods lift",
};

function floorText(access: ListingAccess): string | null {
    const parts = [
        access.floor != null ? floorLabel(access.floor) : null,
        access.lift ? (LIFT_LABELS[access.lift] ?? access.lift) : null,
    ].filter(Boolean);
    return parts.length ? tidyLabel(parts.join(" · ")) : null;
}

function accessItems(access: ListingAccess): IconListItem[] {
    const floor = floorText(access);
    const items: Array<IconListItem | null> = [
        floor ? { key: "floor", icon: LuBuilding2, label: floor } : null,
        access.parking ? { key: "parking", icon: LuCar, label: PARKING_LABELS[access.parking as ParkingType] ?? access.parking } : null,
        access.vehicleLoadIn != null
            ? { key: "load-in", icon: LuTruck, label: access.vehicleLoadIn ? "Drive-up load-in" : "No drive-up load-in" }
            : null,
    ];
    return items.filter((item): item is IconListItem => item !== null);
}

/** "Access and load-in" after the map. Any unknown (null) value is left out. */
export default function AccessDetails({ access }: { access: ListingAccess }) {
    const items = accessItems(access);
    const note = access.loadInNote?.trim();
    if (items.length === 0 && !note) return null;

    return (
        <section aria-labelledby="access-heading" className="space-y-4">
            <Heading as="h2" id="access-heading" title="Access and load-in" variant="h5" />
            {items.length > 0 && <IconList items={items} />}
            {note && <p className="text-sm text-muted-foreground">Load-in: {tidyLabel(note)}</p>}
        </section>
    );
}
