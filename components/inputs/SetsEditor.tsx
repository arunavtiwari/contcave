"use client";

import Image from "next/image";
import { useCallback, useState } from "react";
import { IoAdd, IoClose, IoTrash } from "react-icons/io5";

import ImageUpload from "@/components/inputs/ImageUpload";
import RichTextEditor from "@/components/inputs/RichTextEditor";
import TaxonomyPillSelect from "@/components/inputs/TaxonomyPillSelect";
import Button from "@/components/ui/Button";
import FormField from "@/components/ui/FormField";
import Input from "@/components/ui/Input";
import MediaButton from "@/components/ui/MediaButton";
import { AESTHETICS, SET_FEATURES } from "@/lib/taxonomy";
import { formatINR } from "@/lib/utils";
import { AdditionalSetPricingType } from "@/types/set";

interface SetsEditorProps {
    sets: SetEditorItem[];
    onChange: (sets: SetEditorItem[]) => void;
    pricingType: AdditionalSetPricingType | null;
    disabled?: boolean;
    label?: string;
    description?: string;
    required?: boolean;
    variant?: "vertical" | "horizontal";
    error?: string;
    id?: string;
}

interface SetEditorItem {
    id?: string;
    tempId?: string;
    name: string;
    description?: string | null;
    images: string[];
    price: number | null;
    position?: number;
    aesthetics?: string[];
    setFeatures?: string[];
}

export default function SetsEditor({
    sets,
    onChange,
    pricingType,
    disabled = false,
    isPricingUniform = false,
    uniformPrice,
    onUniformPriceChange,
    label,
    description,
    required,
    variant = "vertical",
    error,
    id = "sets-editor",
}: SetsEditorProps & {
    isPricingUniform?: boolean;
    uniformPrice?: number | null;
    onUniformPriceChange?: (price: number) => void;
}) {
    const [expandedIndex, setExpandedIndex] = useState<number | null>(
        sets.length === 0 ? null : 0
    );

    const addSet = useCallback(() => {
        const newSet: SetEditorItem = {
            tempId: Math.random().toString(36).slice(2, 11),
            name: "",
            description: "",
            images: [],
            price: isPricingUniform && uniformPrice ? uniformPrice : 0,
            position: sets.length,
        };
        onChange([...sets, newSet]);
        setExpandedIndex(sets.length);
    }, [sets, onChange, isPricingUniform, uniformPrice]);

    const removeSet = useCallback(
        (index: number) => {
            onChange(sets.filter((_, i) => i !== index).map((set, position) => ({ ...set, position })));
            if (expandedIndex === index) {
                setExpandedIndex(null);
            } else if (expandedIndex !== null && expandedIndex > index) {
                setExpandedIndex(expandedIndex - 1);
            }
        },
        [sets, onChange, expandedIndex]
    );

    const updateSet = useCallback(
        (index: number, updates: Partial<SetEditorItem>) => {
            const updated = sets.map((s, i) =>
                i === index ? { ...s, ...updates } : s
            );
            onChange(updated);
        },
        [sets, onChange]
    );

    const removeImage = useCallback(
        (setIndex: number, imgIndex: number) => {
            const updated = [...sets];
            updated[setIndex] = {
                ...updated[setIndex],
                images: updated[setIndex].images.filter((_, i) => i !== imgIndex),
            };
            onChange(updated);
        },
        [sets, onChange]
    );

    const priceLabel =
        pricingType === "HOURLY"
            ? "Additional set price per hour"
            : "Additional set price";

    return (
        <FormField
            id={id}
            label={label}
            description={description}
            required={required}
            error={error}
            variant={variant}
            align="start"
        >
            <div className="space-y-4 w-full">

                {isPricingUniform && (
                    <div className="bg-muted p-4 rounded-xl border border-border">
                        <Input
                            id="uniform-price"
                            label={`${priceLabel} (₹) - Applies to ALL sets`}
                            type="number"
                            value={uniformPrice || ""}
                            onNumberChange={(val) => {
                                if (onUniformPriceChange) onUniformPriceChange(val);
                                const updated = sets.map(s => ({ ...s, price: val }));
                                onChange(updated);
                            }}
                            disabled={disabled}
                            min={0}
                            placeholder="0"
                        />
                        <p className="text-xs text-muted-foreground mt-1">
                            This price will be used for every set you add.
                        </p>
                    </div>
                )}

                {sets.length > 0 && (
                    <div className="space-y-3">
                        {sets.map((set, index) => (
                            <div
                                key={set.id || set.tempId || `new-${index}`}
                                className="border border-border rounded-xl overflow-hidden bg-background"
                            >
                                <div
                                    className="flex items-center justify-between p-4 cursor-pointer hover:bg-muted transition"
                                    onClick={() =>
                                        setExpandedIndex(expandedIndex === index ? null : index)
                                    }
                                >
                                    <div
                                        role="button"
                                        tabIndex={0}
                                        aria-expanded={expandedIndex === index}
                                        onKeyDown={(event) => {
                                            if (event.key !== "Enter" && event.key !== " ") return;
                                            event.preventDefault();
                                            setExpandedIndex(expandedIndex === index ? null : index);
                                        }}
                                        className="-m-px flex items-center gap-3 rounded-lg border border-transparent outline-none focus-visible:border-foreground"
                                    >
                                        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-sm font-medium">
                                            {index + 1}
                                        </div>
                                        <div>
                                            <p className="font-medium">
                                                {set.name || `Set ${index + 1}`}
                                            </p>

                                            <p className="text-sm text-muted-foreground">
                                                {formatINR(set.price || 0)}
                                                {pricingType === "HOURLY" ? "/hr" : ""}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            variant="ghost"
                                            isIconOnly
                                            icon={IoTrash}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                removeSet(index);
                                            }}
                                            disabled={disabled}
                                            className="rounded-lg text-danger-text hover:bg-destructive/10"
                                            aria-label="Remove set"
                                        />
                                    </div>
                                </div>

                                {expandedIndex === index && (
                                    <div className="border-t border-border p-4 space-y-4">
                                        <div>
                                            <Input
                                                id={`set-name-${index}`}
                                                label="Set name *"
                                                type="text"
                                                value={set.name}
                                                onChange={(e) =>
                                                    updateSet(index, { name: e.target.value })
                                                }
                                                disabled={disabled}
                                                placeholder="e.g., Studio A, Main Hall"
                                            />
                                        </div>

                                        <div>
                                            <RichTextEditor
                                                id={`set-desc-${index}`}
                                                disabled={disabled}
                                                label="Description"
                                                value={set.description || ""}
                                                onChange={(html) => updateSet(index, { description: html })}
                                                placeholder="Describe what's included in this set"
                                            />
                                        </div>

                                        {!isPricingUniform && (

                                            <div>
                                                <Input
                                                    id={`set-price-${index}`}
                                                    label={`${priceLabel} (₹)`}
                                                    type="number"
                                                    value={set.price === null ? "" : set.price}
                                                    onNumberChange={(val) => {
                                                        updateSet(index, {
                                                            price: val,
                                                        });
                                                    }}
                                                    disabled={disabled}
                                                    min={0}
                                                    placeholder="0"
                                                />
                                            </div>
                                        )}

                                        <TaxonomyPillSelect
                                            label="Aesthetics"
                                            description="Pick up to 6 that best describe this set's look"
                                            vocab={AESTHETICS}
                                            value={set.aesthetics ?? []}
                                            onChange={(v) => updateSet(index, { aesthetics: v })}
                                            max={6}
                                            disabled={disabled}
                                        />

                                        <TaxonomyPillSelect
                                            label="Set features"
                                            description="Physical features present in this set"
                                            vocab={SET_FEATURES}
                                            value={set.setFeatures ?? []}
                                            onChange={(v) => updateSet(index, { setFeatures: v })}
                                            disabled={disabled}
                                        />

                                            <div className="flex flex-wrap gap-2 mb-2">
                                                {set.images.map((img, imgIndex) => (
                                                    <div
                                                        key={imgIndex}
                                                        className="relative w-20 h-20 rounded-lg overflow-hidden group"
                                                    >
                                                        <Image
                                                            src={img}
                                                            alt={`Set ${index + 1} image ${imgIndex + 1}`}
                                                            fill
                                                            sizes="80px"
                                                            className="object-cover"
                                                            unoptimized
                                                        />
                                                        <MediaButton icon={IoClose} tone="dark" size="xs" reveal aria-label="Remove photo"
                                                            onClick={() => removeImage(index, imgIndex)}
                                                            disabled={disabled}
                                                            className="absolute top-1 right-1" />
                                                    </div>
                                                ))}
                                            </div>
                                            <ImageUpload
                                                label="Set images"
                                                uid={`set-upload-${index}`}
                                                onChange={(newUrls) => {
                                                    updateSet(index, { images: newUrls });
                                                }}
                                                values={set.images}
                                            />

                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                <Button
                    type="button"
                    onClick={addSet}
                    disabled={disabled || sets.length >= 50}
                    variant="outline"
                    label="Add set"
                    icon={IoAdd}
                    className="w-full border-dashed"
                />

                {sets.length >= 50 && (
                    <p className="text-sm text-warning-text">Maximum 50 sets allowed</p>
                )}
            </div>
        </FormField>
    );
}

export type { SetEditorItem };

export const SAME_PRICE_OPTIONS = [
  { value: "yes", label: "Yes, same price" },
  { value: "no", label: "No, different prices" },
] as const;

export function samePriceChoice(samePrice: boolean | null | undefined): "yes" | "no" | undefined {
  if (samePrice === true) return "yes";
  if (samePrice === false) return "no";
  return undefined;
}
