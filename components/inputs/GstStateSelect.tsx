"use client";

import Select, { type SelectOption } from "@/components/ui/Select";
import { GST_STATE_NAMES_BY_CODE } from "@/constants/gstStateCodes";

const STATE_OPTIONS: SelectOption[] = Object.entries(GST_STATE_NAMES_BY_CODE)
  .map(([value, label]) => ({ value, label }))
  .sort((a, b) => a.label.localeCompare(b.label));

type Props = {
  id: string;
  label: string;
  value: string | null | undefined;
  onChange: (stateCode: string) => void;
  error?: string;
  required?: boolean;
  description?: string;
};

export default function GstStateSelect({ id, label, value, onChange, error, required, description }: Props) {
  return (
    <Select
      inputId={id}
      label={label}
      description={description}
      required={required}
      isSearchable
      placeholder="Select a state"
      options={STATE_OPTIONS}
      value={STATE_OPTIONS.find((option) => option.value === value) ?? null}
      onChange={(option) => {
        const selected = option as SelectOption | null;
        if (selected) onChange(selected.value);
      }}
      error={error}
    />
  );
}
