"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { IconType } from "react-icons";
import { LuBox, LuCamera, LuImage, LuMic, LuPackage, LuSun, LuUmbrella, LuUsers, LuWrench } from "react-icons/lu";

import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";
import IconList, { ICON_LIST_PREVIEW } from "@/components/ui/IconList";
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
    lighting: LuSun,
    modifiers: LuUmbrella,
    backdrops: LuImage,
    grip: LuWrench,
    audio: LuMic,
    camera: LuCamera,
    props: LuBox,
    crew: LuUsers,
    other: LuPackage,
};

const modalAnchorId = (equipmentId: string) => `${equipmentAnchorId(equipmentId)}-all`;

const scrollToAnchor = (anchorId: string) =>
    document.getElementById(anchorId)?.scrollIntoView({ behavior: "smooth", block: "center" });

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
    anchorId: (equipmentId: string) => string;
    studioName: string;
    quantities: Record<string, number>;
    onQtyChange: (item: EquipmentItem, next: number) => void;
    disabled?: boolean;
};

function ItemList({ items, anchorId, studioName, quantities, onQtyChange, disabled }: ItemListProps) {
    return (
        <IconList
            items={items.map((item) => ({
                key: item.id,
                id: anchorId(item.id),
                icon: CATEGORY_ICONS[categoryOf(item)],
                label: (
                    <>
                        {item.name}
                        {item.quantity > 1 && <span className="ml-1.5 font-normal text-muted-foreground">×{item.quantity}</span>}
                    </>
                ),
                action: item.pricing === "included" ? undefined : (
                    <ItemAction item={item} studioName={studioName} qty={quantities[item.id] ?? 0} onQtyChange={(next) => onQtyChange(item, next)} disabled={disabled} />
                ),
            }))}
        />
    );
}

export default function EquipmentSection({ policy, items, studioName, note, onAddonsChange, disabled }: Props) {
    const [showAll, setShowAll] = useState(false);
    const [quantities, setQuantities] = useState<Record<string, number>>({});
    const groups = useMemo(() => groupEquipment(items), [items]);
    const ordered = useMemo(() => groups.flatMap((group) => group.items), [groups]);
    const preview = useMemo(() => ordered.slice(0, ICON_LIST_PREVIEW), [ordered]);
    const [revealId, setRevealId] = useState<string | null>(null);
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
            if (preview.some((item) => item.id === id)) {
                scrollToAnchor(equipmentAnchorId(id));
                return;
            }
            if (!ordered.some((item) => item.id === id)) return;
            setShowAll(true);
            setRevealId(id);
        };
        window.addEventListener(EQUIPMENT_REVEAL_EVENT, reveal);
        return () => window.removeEventListener(EQUIPMENT_REVEAL_EVENT, reveal);
    }, [preview, ordered]);

    useEffect(() => {
        if (!showAll || !revealId) return;
        const frame = requestAnimationFrame(() => {
            scrollToAnchor(modalAnchorId(revealId));
            setRevealId(null);
        });
        return () => cancelAnimationFrame(frame);
    }, [showAll, revealId]);

    const listProps = { studioName, quantities, onQtyChange: setQty, disabled };
    const summary = equipmentCountSummary(items);

    return (
        <section className="space-y-6" aria-labelledby="equipment-heading">
            <div className="space-y-1">
                <Heading as="h2" id="equipment-heading" title="Equipment" variant="h5" />
                <p className="text-sm text-muted-foreground">
                    {[policy ? EQUIPMENT_POLICY_COPY[policy] : null, summary].filter(Boolean).join(" ")}
                </p>
                {note && <p className="text-xs text-muted-foreground">{note}</p>}
            </div>

            <ItemList items={preview} anchorId={equipmentAnchorId} {...listProps} />

            {ordered.length > ICON_LIST_PREVIEW && (
                <Button variant="link" size="sm" label={`Show all ${ordered.length} items`} onClick={() => setShowAll(true)} />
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
                                <ItemList items={group.items} anchorId={modalAnchorId} {...listProps} />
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
