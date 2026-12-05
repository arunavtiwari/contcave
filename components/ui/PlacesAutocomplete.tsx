"use client";

import { Libraries, useLoadScript } from "@react-google-maps/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { LuMapPin } from "react-icons/lu";

import Combobox, { type ComboboxOption } from "@/components/ui/Combobox";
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

type PlaceOption = ComboboxOption & {
  main_text: string;
  secondary_text: string;
};

interface PlacesAutocompleteProps {
  id: string;
  value?: string;
  onChange: (value: PlaceValue) => void;
  disabled?: boolean;
  label?: string;
  required?: boolean;
  variant?: "vertical" | "horizontal";
  error?: string;
  onResolvingChange?: (resolving: boolean) => void;
}

function PlaceRow({ option }: { option: PlaceOption }) {
  return (
    <span className="flex min-w-0 items-center gap-3 py-1">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <LuMapPin aria-hidden="true" size={15} className="stroke-[2.25]" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium leading-snug text-foreground">{option.main_text}</span>
        {option.secondary_text && <span className="truncate text-xs leading-snug text-muted-foreground">{option.secondary_text}</span>}
      </span>
    </span>
  );
}

export default function PlacesAutocomplete({
  id,
  value,
  onChange,
  disabled = false,
  label,
  required,
  variant = "vertical",
  error,
  onResolvingChange,
}: PlacesAutocompleteProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API || "";
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<PlaceOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [pending, setPending] = useState<PlaceOption | null>(null);
  const [lookupError, setLookupError] = useState<string>();

  useEffect(() => {
    onResolvingChange?.(pending !== null);
    return () => onResolvingChange?.(false);
  }, [pending, onResolvingChange]);
  const predictionId = useRef(0);
  const lookupId = useRef(0);

  const autocompleteService = useRef<google.maps.places.AutocompleteService | null>(null);
  const placesService = useRef<google.maps.places.PlacesService | null>(null);

  const { isLoaded, loadError } = useLoadScript({ googleMapsApiKey: apiKey, libraries: LIBRARIES });

  useEffect(() => {
    if (isLoaded && !autocompleteService.current) {
      autocompleteService.current = new google.maps.places.AutocompleteService();
    }
  }, [isLoaded]);

  const handleSearch = useCallback((query: string) => {
    setSearch(query);
    const request = ++predictionId.current;
    if (query.trim().length < MIN_QUERY_LENGTH || !autocompleteService.current) {
      setOptions([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    autocompleteService.current.getPlacePredictions(
      { input: query, types: ["geocode", "establishment"], componentRestrictions: { country: "in" } },
      (results) => {
        if (request !== predictionId.current) return;
        setSearching(false);
        setOptions((results ?? []).map((result) => ({
          value: result.place_id,
          label: result.description,
          main_text: result.structured_formatting.main_text,
          secondary_text: result.structured_formatting.secondary_text,
        })));
      }
    );
  }, []);

  const handleSelect = useCallback((option: PlaceOption) => {
    const request = ++lookupId.current;
    setPending(option);
    setLookupError(undefined);
    if (!placesService.current) {
      placesService.current = new google.maps.places.PlacesService(document.createElement("div"));
    }

    placesService.current.getDetails(
      { placeId: option.value, fields: ["geometry", "formatted_address", "name"] },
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
          placeId: option.value,
        });
      }
    );
  }, [onChange]);

  if (!apiKey) return <div className="text-sm text-danger-text">Missing NEXT_PUBLIC_GOOGLE_MAPS_API.</div>;
  if (loadError) return <div className="text-sm text-danger-text">Google Maps failed to load.</div>;

  return (
    <Combobox
      id={id}
      label={label}
      required={required}
      error={error || lookupError}
      variant={variant}
      disabled={disabled || !isLoaded}
      placeholder="Search for a location"
      searchPlaceholder="Search for a location"
      emptyText={search.trim().length >= MIN_QUERY_LENGTH ? "No locations found" : `Type at least ${MIN_QUERY_LENGTH} characters to search`}
      search={search}
      onSearchChange={handleSearch}
      shouldFilter={false}
      loading={searching}
      options={options}
      value={pending?.value}
      valueLabel={pending?.label ?? value}
      onChange={(_value, option) => handleSelect(option)}
      renderOption={(option) => <PlaceRow option={option} />}
    />
  );
}
