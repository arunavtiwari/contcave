"use client";

import RadioGroup from "@/components/ui/RadioGroup";

type ChoicePillsProps<T extends string> = {
    label: string;
    options: readonly { value: T; label: string }[];
    value: T | null;
    onChange: (value: T) => void;
};

export default function ChoicePills<T extends string>({ label, options, value, onChange }: ChoicePillsProps<T>) {
    return <RadioGroup layout="chips" aria-label={label} options={options} value={value} onChange={onChange} />;
}
