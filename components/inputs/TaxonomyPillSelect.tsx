"use client";

import React from "react";

import { DetailLabel } from "@/components/ui/DetailList";
import FormField from "@/components/ui/FormField";
import ToggleChip from "@/components/ui/ToggleChip";
import { toSentenceCase } from "@/lib/strings";
import { TaxonomyItem } from "@/lib/taxonomy";

interface TaxonomyPillSelectProps {
    label: string;
    description?: string;
    variant?: "vertical" | "horizontal";
    vocab: TaxonomyItem[];
    value: string[];
    onChange: (next: string[]) => void;
    max?: number;
    disabled?: boolean;
}

const TaxonomyPillSelect: React.FC<TaxonomyPillSelectProps> = ({
    label,
    description,
    variant,
    vocab,
    value,
    onChange,
    max,
    disabled,
}) => {
    const toggle = (itemLabel: string) => {
        if (disabled) return;
        const selected = value.includes(itemLabel);
        if (selected) {
            onChange(value.filter((v) => v !== itemLabel));
        } else {
            if (max && value.length >= max) return;
            onChange([...value, itemLabel]);
        }
    };

    const isFull = Boolean(max && value.length >= max);

    const renderPills = (items: TaxonomyItem[]) => (
        <div className="w-full flex flex-wrap gap-2">
            {items.map((item) => {
                const selected = value.includes(item.label);
                return (
                    <ToggleChip
                        key={item.slug}
                        selected={selected}
                        disabled={disabled || (isFull && !selected)}
                        onClick={() => toggle(item.label)}
                    >
                        {toSentenceCase(item.label)}
                    </ToggleChip>
                );
            })}
        </div>
    );

    const groups = Array.from(new Set(vocab.map((item) => item.group).filter((group): group is string => !!group)));

    return (
        <FormField label={label} description={description} variant={variant} align="start">
            {groups.length === 0 ? renderPills(vocab) : (
                <div className="flex w-full flex-col gap-4">
                    {groups.map((group) => (
                        <div key={group} className="flex flex-col gap-2">
                            <DetailLabel>{group}</DetailLabel>
                            {renderPills(vocab.filter((item) => item.group === group))}
                        </div>
                    ))}
                    {vocab.some((item) => !item.group) && renderPills(vocab.filter((item) => !item.group))}
                </div>
            )}
        </FormField>
    );
};

export default TaxonomyPillSelect;
