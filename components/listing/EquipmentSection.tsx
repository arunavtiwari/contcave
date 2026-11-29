"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { IconType } from "react-icons";
import { FiBox, FiCamera, FiImage, FiMic, FiPackage, FiSun, FiTool, FiUmbrella, FiUsers } from "react-icons/fi";

import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import QuantityStepper from "@/components/ui/QuantityStepper";
import { useStudioPageUrl } from "@/hooks/useStudioPageUrl";
import {
    addonIdFor,
    categoryOf,
    EQUIPMENT_CATEGORY_LABELS,
    EQUIPMENT_POLICY_COPY,
    EQUIPMENT_REVEAL_EVENT,
    equipmentAnchorId,
    type EquipmentCategory,
    equipmentCountSummary,
    type EquipmentItem,
    type EquipmentPolicy,
    groupEquipment,
} from "@/lib/listing/equipment";
import { formatINR } from "@/lib/utils";
import { buildWhatsAppUrl, equipmentRequestMessage } from "@/lib/whatsapp/urls";
import type { Addon } from "@/types/addon";

const CATEGORY_ICONS: Record<EquipmentCategory, IconType> = {
    lighting: FiSun,
    modifiers: FiUmbrella,
    backdrops: FiImage,
    grip: FiTool,
    audio: FiMic,
    camera: FiCamera,
    props: FiBox,
    crew: FiUsers,
    other: FiPackage,
};

const PREVIEW_COUNT = 6;

type Props = {
    policy: EquipmentPolicy | null;
    items: EquipmentItem[];
    studioName: string;
    note?: string | null;
    onAddonsChange: (selected: Addon[]) => void;
    disabled?: boolean;
};

type ItemListProps = {
    items: EquipmentItem[];
    studioName: string;
    quantities: Record<string, number>;
    onQtyChange: (item: EquipmentItem, next: number) => void;
    disabled?: boolean;
};

function ItemName({ item, category }: { item: EquipmentItem; category: EquipmentCategory }) {
    const Icon = CATEGORY_ICONS[category];
    return (
        <span className="flex min-w-0 items-center gap-3">
            <Icon size={20} aria-hidden="true" className="shrink-0 text-muted-foreground" />
            <span className="line-clamp-2 min-w-0 text-sm font-medium text-foreground">
                {item.name}
                {item.quantity > 1 && <span className="ml-1.5 font-normal text-muted-foreground">×{item.quantity}</span>}
            </span>
        </span>
    );
}

function ItemList({ items, studioName, quantities, onQtyChange, disabled }: ItemListProps) {
    return (
        <ul className="grid grid-cols-1 gap-x-6 gap-y-3.5 sm:grid-cols-2">
            {items.map((item) => (
                <li key={item.id} id={equipmentAnchorId(item.id)} className="flex min-h-8 scroll-mt-28 items-center justify-between gap-3">
                    <ItemName item={item} category={categoryOf(item)} />
                    <ItemAction item={item} studioName={studioName} qty={quantities[item.id] ?? 0} onQtyChange={(next) => onQtyChange(item, next)} disabled={disabled} />
                </li>
            ))}
        </ul>
    );
}

export default function EquipmentSection({ policy, items, studioName, note, onAddonsChange, disabled }: Props) {
    const [showAll, setShowAll] = useState(false);
    const [quantities, setQuantities] = useState<Record<string, number>>({});
    const groups = useMemo(() => groupEquipment(items), [items]);
    const ordered = useMemo(() => groups.flatMap((group) => group.items), [groups]);
    const lastSignature = useRef("");

    useEffect(() => {
        const selected: Addon[] = items
            .filter((item) => item.pricing === "paid" && (quantities[item.id] ?? 0) > 0)
            .map((item) => ({
                id: addonIdFor(item),
                name: item.name,
                price: item.price ?? 0,
                imageUrl: item.image ?? "",
                qty: quantities[item.id],
            }));
        const signature = selected.map((addon) => `${addon.id}:${addon.qty}`).join(",");
        if (signature !== lastSignature.current) {
            lastSignature.current = signature;
            onAddonsChange(selected);
        }
    }, [items, quantities, onAddonsChange]);

    const setQty = useCallback((item: EquipmentItem, next: number) => {
        const cap = item.availableQty ?? Number.POSITIVE_INFINITY;
        setQuantities((prev) => ({ ...prev, [item.id]: Math.max(0, Math.min(next, cap)) }));
    }, []);

    useEffect(() => {
        const reveal = (event: Event) => {
            const id = (event as CustomEvent<string>).detail;
            if (!items.some((item) => item.id === id)) return;
            setShowAll(true);
            requestAnimationFrame(() => {
                document.getElementById(equipmentAnchorId(id))?.scrollIntoView({ behavior: "smooth", block: "center" });
            });
        };
        window.addEventListener(EQUIPMENT_REVEAL_EVENT, reveal);
        return () => window.removeEventListener(EQUIPMENT_REVEAL_EVENT, reveal);
    }, [items]);

    const listProps = { studioName, quantities, onQtyChange: setQty, disabled };
    const summary = equipmentCountSummary(items);

    return (
        <section className="space-y-4" aria-labelledby="equipment-heading">
            <div className="space-y-1">
                <Heading as="h2" id="equipment-heading" title="Equipment" variant="h5" />
                <p className="text-sm text-muted-foreground">
                    {[policy ? EQUIPMENT_POLICY_COPY[policy] : null, summary].filter(Boolean).join(" ")}
                </p>
                {note && <p className="text-xs text-muted-foreground">{note}</p>}
            </div>

            <ItemList items={ordered.slice(0, PREVIEW_COUNT)} {...listProps} />

            {ordered.length > PREVIEW_COUNT && (
                <Button variant="outline" fit label={`Show all ${ordered.length} items`} onClick={() => setShowAll(true)} />
            )}

            <Modal
                isOpen={showAll}
                onCloseAction={() => setShowAll(false)}
                title="Equipment"
                customWidth="max-w-2xl"
                body={
                    <div className="space-y-6">
                        {groups.map((group) => (
                            <section key={group.category} aria-label={EQUIPMENT_CATEGORY_LABELS[group.category]} className="space-y-3">
                                <h3 className="text-sm font-semibold text-foreground">{EQUIPMENT_CATEGORY_LABELS[group.category]}</h3>
                                <ItemList items={group.items} {...listProps} />
                            </section>
                        ))}
                    </div>
                }
            />
        </section>
    );
}

function ItemAction({
    item,
    studioName,
    qty,
    onQtyChange,
    disabled,
}: {
    item: EquipmentItem;
    studioName: string;
    qty: number;
    onQtyChange: (next: number) => void;
    disabled?: boolean;
}) {
    const studioUrl = useStudioPageUrl();
    if (item.pricing === "included") return null;

    if (item.pricing === "on_request") {
        return (
            <Button
                href={buildWhatsAppUrl(equipmentRequestMessage(studioName, item.name, studioUrl))}
                target="_blank"
                data-tracking-source="equipment_on_request"
                aria-disabled={disabled || undefined}
                tabIndex={disabled ? -1 : undefined}
                variant="link"
                fit
                label="Ask"
                className="shrink-0 text-sm"
            />
        );
    }

    const cap = item.availableQty ?? Number.POSITIVE_INFINITY;
    const priceLabel = `${formatINR(item.price ?? 0)}${item.priceUnit === "per_hour" ? " / hr" : ""}`;
    const bookable = item.priceUnit !== "per_hour";

    return (
        <span className="flex shrink-0 items-center gap-3">
            <span className="text-sm tabular-nums text-muted-foreground">{priceLabel}</span>
            {bookable && <QuantityStepper value={qty} max={cap} onChange={onQtyChange} itemName={item.name} disabled={disabled} />}
        </span>
    );
}
