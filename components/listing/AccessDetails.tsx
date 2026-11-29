import type { IconType } from "react-icons";
import { LuBuilding2, LuCar, LuInfo, LuTruck } from "react-icons/lu";

import { floorLabel, type ListingAccess, PARKING_LABELS, type ParkingType } from "@/lib/listing/equipment";
import { cn } from "@/lib/utils";

const LIFT_LABELS: Record<string, string> = {
    none: "No lift",
    passenger: "Passenger lift",
    goods: "Goods lift",
};

type Row = { icon: IconType; title: string; detail?: string; caution?: boolean };

function accessRows(access: ListingAccess): Row[] {
    const rows: Array<Row | null> = [
        access.floor != null || access.lift
            ? {
                  icon: LuBuilding2,
                  title: access.floor != null ? floorLabel(access.floor) : (LIFT_LABELS[access.lift ?? ""] ?? ""),
                  detail: access.floor != null && access.lift ? LIFT_LABELS[access.lift] ?? access.lift : undefined,
                  caution: access.lift === "none",
              }
            : null,
        access.parking ? { icon: LuCar, title: PARKING_LABELS[access.parking as ParkingType] ?? access.parking } : null,
        access.vehicleLoadIn != null
            ? { icon: LuTruck, title: access.vehicleLoadIn ? "Drive-up load-in" : "No drive-up load-in" }
            : null,
        access.loadInNote?.trim() ? { icon: LuInfo, title: "Load-in", detail: access.loadInNote.trim() } : null,
    ];
    return rows.filter((row): row is Row => row !== null);
}

/** "Access and load-in" beside the map. Any unknown (null) value is left out. */
export default function AccessDetails({ access }: { access: ListingAccess }) {
    const rows = accessRows(access);
    if (rows.length === 0) return null;

    return (
        <section aria-labelledby="access-heading" className="space-y-3">
            <h3 id="access-heading" className="text-sm font-semibold text-foreground">Access and load-in</h3>
            <ul className="grid grid-cols-1 gap-x-6 gap-y-3.5 sm:grid-cols-2">
                {rows.map(({ icon: Icon, title, detail, caution }) => (
                    <li key={title} className="flex items-start gap-3">
                        <Icon size={20} aria-hidden="true" className={cn("mt-0.5 shrink-0", caution ? "text-warning" : "text-muted-foreground")} />
                        <span className="min-w-0 text-sm">
                            <span className="block font-medium text-foreground">{title}</span>
                            {detail && <span className="block text-muted-foreground">{detail}</span>}
                        </span>
                    </li>
                ))}
            </ul>
        </section>
    );
}
