"use client";

import Flag from "react-world-flags";

import Select from "@/components/ui/Select";
import useIndianCities from "@/hooks/useCities";

type CitySelectValue = {
  value: string;
  label: string;
  state: string;
  region?: string;
  latlng: number[];
};

type Props = {
  value?: Partial<CitySelectValue> | null;
  locationValue?: string;
  onChange: (value: CitySelectValue) => void;
  size?: "sm" | "md";
  label?: string;
  required?: boolean;
  variant?: "vertical" | "horizontal";
  labelWidth?: string;
  error?: string;
  placeholder?: string;
};

function CitySelect({ value, locationValue, onChange, size = "sm", label, required, variant = "vertical", labelWidth, error, placeholder = "Select a city" }: Props) {
  const { getAll } = useIndianCities();

  const options = getAll();
  const selectedValue = options.find((opt) =>
    opt.value.toLowerCase() === value?.value?.toLowerCase() ||
    (locationValue && opt.value.toLowerCase() === locationValue.toLowerCase())
  ) || null;

  return (
    <Select
      inputId="city-select"
      placeholder={placeholder}
      isClearable={false}
      isSearchable
      options={options}
      value={selectedValue}
      onChange={(value) => onChange(value as CitySelectValue)}
      size={size}
      label={label}
      required={required}
      variant={variant}
      labelWidth={labelWidth}
      error={error}
      formatOptionLabel={(data) => {
        const option = data as unknown as CitySelectValue;
        return (
          <div className="flex flex-row items-center gap-3 cursor-pointer">
            <Flag code={option.value} className="w-5" />
            <div>
              {option.label}
              <span className="text-muted-foreground ml-1">{option.region}</span>
            </div>
          </div>
        );
      }}
    />
  );
}

export default CitySelect;
