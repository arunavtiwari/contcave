"use client";

import { useId } from "react";
import { IoAdd, IoCopyOutline, IoTrashOutline } from "react-icons/io5";

import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import RadioGroup from "@/components/ui/RadioGroup";
import Select from "@/components/ui/Select";
import ToggleChip from "@/components/ui/ToggleChip";
import {
    EQUIPMENT_CATEGORIES,
    EQUIPMENT_CATEGORY_LABELS,
    type EquipmentCategory,
    type EquipmentItem,
    type EquipmentPolicy,
    type EquipmentPricing,
} from "@/lib/listing/equipment";

export type EquipmentEditorValue = {
    policy: EquipmentPolicy | null;
    items: EquipmentItem[];
};

const POLICY_OPTIONS: Array<{ value: EquipmentPolicy; label: string; hint: string }> = [
    { value: "all_bookings", label: "Every booking", hint: "Included gear comes with hourly bookings and packages" },
    { value: "packages_only", label: "Packages only", hint: "Included gear comes with packages; hourly bookings add gear" },
    { value: "none", label: "No equipment", hint: "Guests bring their own or add paid gear" },
];

const PRICING_OPTIONS: Array<{ value: EquipmentPricing; label: string }> = [
    { value: "included", label: "Included" },
    { value: "paid", label: "Paid" },
    { value: "on_request", label: "On request" },
];

const STARTER_ITEMS: Array<{ name: string; category: EquipmentCategory }> = [
    { name: "LED light", category: "lighting" },
    { name: "Strobe / flash", category: "lighting" },
    { name: "Softbox", category: "modifiers" },
    { name: "Umbrella", category: "modifiers" },
    { name: "Reflector", category: "modifiers" },
    { name: "C-stand", category: "grip" },
    { name: "Light stand", category: "grip" },
    { name: "Paper backdrop", category: "backdrops" },
    { name: "Cyclorama wall", category: "backdrops" },
    { name: "Lavalier mic", category: "audio" },
    { name: "Podcast mic", category: "audio" },
    { name: "Tripod", category: "camera" },
];

const newItemId = () => {
    const random = typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, "")
        : Math.random().toString(36).slice(2) + Date.now().toString(36);
    return `eq_${random.slice(0, 16).toLowerCase()}`;
};

const blankItem = (overrides: Partial<EquipmentItem> = {}): EquipmentItem => ({
    id: newItemId(),
    name: "",
    category: "lighting",
    quantity: 1,
    pricing: "included",
    price: null,
    priceUnit: null,
    availableQty: null,
    image: null,
    legacyAddonId: null,
    sortOrder: 0,
    ...overrides,
});

const CATEGORY_OPTIONS: Array<{ value: EquipmentCategory; label: string }> = EQUIPMENT_CATEGORIES.map((category) => ({
    value: category,
    label: EQUIPMENT_CATEGORY_LABELS[category],
}));

export default function EquipmentEditor({
    value,
    onChange,
    error,
}: {
    value: EquipmentEditorValue;
    onChange: (value: EquipmentEditorValue) => void;
    error?: string;
}) {
    const { policy, items } = value;
    const policyLabelId = useId();
    const setItems = (next: EquipmentItem[]) => onChange({ policy, items: next.map((item, index) => ({ ...item, sortOrder: index })) });
    const updateItem = (id: string, patch: Partial<EquipmentItem>) =>
        setItems(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));

    const starterChecked = (name: string) => items.some((item) => item.name.trim().toLowerCase() === name.toLowerCase());
    const toggleStarter = (starter: (typeof STARTER_ITEMS)[number]) => {
        if (starterChecked(starter.name)) {
            setItems(items.filter((item) => item.name.trim().toLowerCase() !== starter.name.toLowerCase()));
        } else {
            setItems([...items, blankItem({ name: starter.name, category: starter.category })]);
        }
    };

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
                <p id={policyLabelId} className="text-sm font-semibold text-foreground">When does included equipment come with a booking?</p>
                <RadioGroup
                    layout="tiles"
                    aria-labelledby={policyLabelId}
                    options={POLICY_OPTIONS}
                    value={policy}
                    onChange={(next) => onChange({ policy: next, items })}
                    className="sm:grid-cols-3"
                />
            </div>

            <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold text-foreground">Quick add</p>
                <p className="text-xs text-muted-foreground">Tick what your studio has. You can edit names, quantities and pricing below.</p>
                <div className="flex flex-wrap gap-2">
                    {STARTER_ITEMS.map((starter) => {
                        const checked = starterChecked(starter.name);
                        return (
                            <ToggleChip key={starter.name} selected={checked} onClick={() => toggleStarter(starter)}>
                                {checked ? "✓ " : "+ "}{starter.name}
                            </ToggleChip>
                        );
                    })}
                </div>
            </div>

            <div className="flex flex-col gap-3">
                <p className="text-sm font-semibold text-foreground">Equipment items</p>
                {items.length === 0 && (
                    <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                        No items yet. Use Quick add above or add a row.
                    </p>
                )}
                {items.map((item, index) => (
                    <div key={item.id} className="flex flex-col gap-3 rounded-xl border border-border p-3">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr_90px]">
                            <Input
                                id={`equipment-name-${item.id}`}
                                label="Name"
                                placeholder="e.g. Godox SL150 LED"
                                maxLength={100}
                                value={item.name}
                                onChange={(event) => updateItem(item.id, { name: event.target.value })}
                            />
                            <Select
                                label="Category"
                                aria-label="Category"
                                options={CATEGORY_OPTIONS}
                                value={CATEGORY_OPTIONS.find((option) => option.value === item.category) ?? null}
                                onChange={(option) => {
                                    if (option) updateItem(item.id, { category: option.value });
                                }}
                            />
                            <Input
                                id={`equipment-qty-${item.id}`}
                                placeholder="1"
                                label="Qty"
                                type="number"
                                min={1}
                                value={item.quantity}
                                onNumberChange={(next) => updateItem(item.id, { quantity: Math.max(1, next) })}
                            />
                        </div>

                        <div className="flex flex-wrap items-end gap-3">
                            <RadioGroup
                                layout="segmented"
                                className="inline-flex w-auto flex-wrap gap-1 rounded-lg border border-border bg-transparent p-1"
                                itemClassName={() => "min-h-11 flex-none rounded-md px-3 py-1.5 text-xs text-muted-foreground data-[state=unchecked]:hover:bg-muted data-[state=checked]:bg-foreground data-[state=checked]:text-background data-[state=checked]:focus-visible:border-neutral-500 sm:min-h-0"}
                                aria-label={`Pricing for ${item.name || `item ${index + 1}`}`}
                                options={PRICING_OPTIONS}
                                value={item.pricing as EquipmentPricing}
                                onChange={(pricing) => updateItem(item.id, {
                                    pricing,
                                    ...(pricing === "paid" ? { priceUnit: item.priceUnit ?? "per_booking" } : { price: null, priceUnit: null, availableQty: null }),
                                })}
                            />
                            {item.pricing === "paid" && (
                                <>
                                    <div className="w-32">
                                        <Input
                                            id={`equipment-price-${item.id}`}
                                            placeholder="e.g. 500"
                                            label="Price (₹ per booking)"
                                            type="number"
                                            min={1}
                                            value={item.price ?? ""}
                                            onNumberChange={(next) => updateItem(item.id, { price: next > 0 ? next : null })}
                                        />
                                    </div>
                                    <div className="w-28">
                                        <Input
                                            id={`equipment-available-${item.id}`}
                                            label="Available"
                                            type="number"
                                            min={0}
                                            placeholder="No limit"
                                            value={item.availableQty ?? ""}
                                            onChange={(event) => updateItem(item.id, { availableQty: event.target.value === "" ? null : Math.max(0, Number(event.target.value)) })}
                                        />
                                    </div>
                                </>
                            )}
                            <div className="ml-auto flex gap-1">
                                <Button
                                    variant="ghost"
                                    fit
                                    icon={IoCopyOutline}
                                    label="Duplicate"
                                    onClick={() => setItems([...items.slice(0, index + 1), { ...item, id: newItemId(), legacyAddonId: null }, ...items.slice(index + 1)])}
                                    className="px-3 text-muted-foreground hover:text-foreground"
                                />
                                <Button
                                    variant="ghost"
                                    fit
                                    icon={IoTrashOutline}
                                    label="Remove"
                                    onClick={() => setItems(items.filter((other) => other.id !== item.id))}
                                    className="px-3 text-danger-text hover:bg-destructive/10"
                                />
                            </div>
                        </div>
                    </div>
                ))}
                <Button variant="outline" rounded fit icon={IoAdd} label="Add item" onClick={() => setItems([...items, blankItem()])} />
                {error && <p className="text-sm text-danger-text">{error}</p>}
            </div>
        </div>
    );
}
