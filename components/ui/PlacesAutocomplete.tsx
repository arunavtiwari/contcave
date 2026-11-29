"use client";

import { Libraries, useLoadScript } from "@react-google-maps/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { FiCheck } from "react-icons/fi";
import { LuMapPin } from "react-icons/lu";
import { components, type NoticeProps, type OptionProps, type SingleValue } from "react-select";

import Select, { SelectOption } from "@/components/ui/Select";
import { distanceKm } from "@/lib/geo";
import { placeAddress } from "@/lib/listing/locality";

const LIBRARIES: Libraries = ["places"];
const MIN_QUERY_LENGTH = 3;
const LOOKUP_ERROR = "We couldn't find that address on the map. Pick another suggestion.";

type LatLngTuple = [number, number];

export interface PlaceValue {
  display_name: string;
  name: string;
  latlng: LatLngTuple;
  radiusKm: number | null;
  placeId?: string;
}

interface PlaceOption extends SelectOption {
  place_id: string;
  main_text: string;
  secondary_text: string;
}

interface PlacesAutocompleteProps {
  id: string;
  value?: string;
  onChange: (value: PlaceValue) => void;
  disabled?: boolean;
  className?: string;
  label?: string;
  required?: boolean;
  variant?: "vertical" | "horizontal";
  error?: string;
}

const toOption = (text: string): PlaceOption => ({ value: text, label: text, place_id: "", main_text: text, secondary_text: "" });

function PlaceOptionRow(props: OptionProps<PlaceOption, false>) {
  const { data, isSelected } = props;
  return (
    <components.Option {...props}>
      <div className="flex items-center justify-between w-full gap-3 py-1">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <LuMapPin aria-hidden="true" size={15} className="stroke-[2.25]" />
          </div>
          <div className="flex flex-col min-w-0 flex-1 text-left justify-center">
            <span className="truncate text-sm leading-snug font-medium text-foreground">{data.main_text}</span>
            {data.secondary_text && (
              <span className="truncate text-xs text-muted-foreground font-normal leading-snug">{data.secondary_text}</span>
            )}
          </div>
        </div>
        {isSelected && <FiCheck aria-hidden="true" size={15} className="text-foreground shrink-0 ml-auto" />}
      </div>
    </components.Option>
  );
}

function NoPlacesMessage(props: NoticeProps<PlaceOption, false>) {
  const hasQuery = props.selectProps.inputValue.length >= MIN_QUERY_LENGTH;
  return (
    <components.NoOptionsMessage {...props}>
      <span className="text-xs text-muted-foreground py-2 block">
        {hasQuery ? "No locations found" : `Type at least ${MIN_QUERY_LENGTH} characters to search`}
      </span>
    </components.NoOptionsMessage>
  );
}

const SELECT_COMPONENTS = {
  DropdownIndicator: () => null,
  IndicatorSeparator: () => null,
  Option: PlaceOptionRow,
  NoOptionsMessage: NoPlacesMessage,
};

export default function PlacesAutocomplete({
  id,
  value,
  onChange,
  disabled = false,
  className = "",
  label,
  required,
  variant = "vertical",
  error,
}: PlacesAutocompleteProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API || "";
  const [pending, setPending] = useState<PlaceOption | null>(null);
  const [lookupError, setLookupError] = useState<string>();
  const lookupId = useRef(0);

  const autocompleteService = useRef<google.maps.places.AutocompleteService | null>(null);
  const placesService = useRef<google.maps.places.PlacesService | null>(null);

  const { isLoaded, loadError } = useLoadScript({ googleMapsApiKey: apiKey, libraries: LIBRARIES });

  useEffect(() => {
    if (isLoaded && !autocompleteService.current) {
      autocompleteService.current = new google.maps.places.AutocompleteService();
    }
  }, [isLoaded]);

  const loadOptions = useCallback((inputValue: string, callback: (options: PlaceOption[]) => void) => {
    if (inputValue.length < MIN_QUERY_LENGTH || !autocompleteService.current) {
      callback([]);
      return;
    }

    autocompleteService.current.getPlacePredictions(
      { input: inputValue, types: ["geocode", "establishment"], componentRestrictions: { country: "in" } },
      (results) => {
        callback((results || []).map((result) => ({
          value: result.description,
          label: result.description,
          place_id: result.place_id,
          main_text: result.structured_formatting.main_text,
          secondary_text: result.structured_formatting.secondary_text,
        })));
      }
    );
  }, []);

  const handleSelect = useCallback((option: SingleValue<PlaceOption>) => {
    if (!option) return;

    const request = ++lookupId.current;
    setPending(option);
    setLookupError(undefined);
    if (!placesService.current) {
      placesService.current = new google.maps.places.PlacesService(document.createElement("div"));
    }

    placesService.current.getDetails(
      { placeId: option.place_id, fields: ["geometry", "formatted_address", "name"] },
      (place, status) => {
        if (request !== lookupId.current) return;
        setPending(null);
        const location = place?.geometry?.location;
        if (status !== google.maps.places.PlacesServiceStatus.OK || !location) {
          setLookupError(LOOKUP_ERROR);
          return;
        }
        const center: LatLngTuple = [location.lat(), location.lng()];
        const corner = place.geometry?.viewport?.getNorthEast();
        onChange({
          display_name: placeAddress({ description: option.label, name: place.name, formattedAddress: place.formatted_address }),
          name: place.name || option.main_text,
          latlng: center,
          radiusKm: corner ? distanceKm(center, [corner.lat(), corner.lng()]) : null,
          placeId: option.place_id,
        });
      }
    );
  }, [onChange]);

  if (!apiKey) return <div className="text-sm text-destructive">Missing NEXT_PUBLIC_GOOGLE_MAPS_API.</div>;
  if (loadError) return <div className="text-sm text-destructive">Google Maps failed to load.</div>;

  return (
    <Select<PlaceOption>
      inputId={id}
      label={label}
      required={required}
      error={error || lookupError}
      variant={variant}
      className={className}
      isAsync
      cacheOptions
      defaultOptions
      loadOptions={loadOptions}
      value={pending ?? (value ? toOption(value) : null)}
      onChange={handleSelect}
      placeholder="Search for a location"
      isDisabled={disabled || !isLoaded}
      isSearchable
      components={SELECT_COMPONENTS}
    />
  );
}
