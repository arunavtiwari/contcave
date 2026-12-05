"use client";

import Combobox from "@/components/ui/Combobox";
import type { FieldTriggerSize } from "@/components/ui/fieldTrigger";
import { type City, INDIAN_CITIES } from "@/hooks/useCities";

type Props = {
  value?: { value?: string } | null;
  locationValue?: string | null;
  onChange: (city: City) => void;
  size?: FieldTriggerSize;
  label?: string;
  required?: boolean;
  variant?: "vertical" | "horizontal";
  labelWidth?: string;
  error?: string;
  placeholder?: string;
};

const findCity = (name?: string | null) => (name ? INDIAN_CITIES.find((city) => city.value.toLowerCase() === name.toLowerCase()) : undefined);

export default function CitySelect({ value, locationValue, onChange, placeholder = "Select a city", ...field }: Props) {
  const selected = findCity(value?.value) ?? findCity(locationValue);

  return (
    <Combobox
      {...field}
      id="city-select"
      placeholder={placeholder}
      searchPlaceholder="Search cities"
      emptyText="No city found"
      options={INDIAN_CITIES}
      value={selected?.value}
      onChange={(_value, city) => onChange(city)}
    />
  );
}
