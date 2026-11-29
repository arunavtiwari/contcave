import type { IconType } from "react-icons";
import { LuBuilding2, LuLightbulb, LuRuler, LuUsers } from "react-icons/lu";

import Pill from "@/components/ui/Pill";
import {
    type EquipmentItem,
    type EquipmentPolicy,
    floorChip,
    LIGHTING_TIER_LABELS,
    lightingTier,
    type ListingAccess,
} from "@/lib/listing/equipment";
import { cn, formatNumber } from "@/lib/utils";

type Props = {
    carpetArea?: number | null;
    maximumPax?: number | null;
    access: ListingAccess | null;
    equipment: { policy: EquipmentPolicy | null; items: EquipmentItem[] } | null;
};

type Fact = { icon: IconType; label: string; caution?: boolean };

export default function ListingQuickFacts({ carpetArea, maximumPax, access, equipment }: Props) {
    const floor = floorChip(access);
    const tier = equipment?.policy === "all_bookings" ? lightingTier(equipment.items) : null;
    if (!floor && !tier) return null;

    const facts: Fact[] = [
        carpetArea ? { icon: LuRuler, label: `${formatNumber(carpetArea)} sq ft` } : null,
        maximumPax ? { icon: LuUsers, label: `Up to ${maximumPax} people` } : null,
        floor ? { icon: LuBuilding2, label: floor.label, caution: floor.warning } : null,
        tier ? { icon: LuLightbulb, label: LIGHTING_TIER_LABELS[tier] } : null,
    ].filter((fact): fact is Fact => fact !== null);

    return (
        <ul className="flex flex-wrap gap-2" aria-label="Quick facts">
            {facts.map(({ icon, label, caution }) => (
                <li key={label}>
                    <Pill
                        icon={icon}
                        label={label}
                        variant="secondary"
                        size="md"
                        className={cn("tracking-normal [&>svg]:size-3.5", caution ? "[&>svg]:text-warning" : "[&>svg]:text-muted-foreground")}
                    />
                </li>
            ))}
        </ul>
    );
}
