"use client";

import Combobox, { type ComboboxOption } from "@/components/ui/Combobox";
import { GST_STATE_NAMES_BY_CODE } from "@/constants/gstStateCodes";

const STATE_OPTIONS: ComboboxOption[] = Object.entries(GST_STATE_NAMES_BY_CODE)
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
    <Combobox
      id={id}
      label={label}
      description={description}
      required={required}
      placeholder="Select a state"
      searchPlaceholder="Search states"
      emptyText="No state found"
      options={STATE_OPTIONS}
      value={value}
      onChange={onChange}
      error={error}
    />
  );
}
