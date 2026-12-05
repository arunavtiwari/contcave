"use client";

import { CommandItem } from "cmdk";
import { FiAlertCircle, FiClock, FiMapPin, FiNavigation } from "react-icons/fi";

import Tooltip from "@/components/ui/Tooltip";
import type { AreaSuggestion } from "@/hooks/useGooglePlaces";
import type { BrowseLocation } from "@/lib/listing/browseLocation";
import { cn } from "@/lib/utils";

/**
 * The contents of the location picker, shared by the desktop dropdown and the mobile sheet so
 * the two can never drift apart. cmdk owns the active row and the keyboard: these rows only render.
 */

/** Rows the arrow keys move through. Popular areas are chips and are reached with Tab instead. */
export type PickerRow =
    | { kind: "detect" }
    | { kind: "recent"; location: BrowseLocation }
    | { kind: "suggestion"; suggestion: AreaSuggestion };

export const rowKey = (row: PickerRow) =>
    row.kind === "detect"
        ? "detect"
        : row.kind === "recent"
            ? `recent:${row.location.label}`
            : `suggestion:${row.suggestion.placeId}`;

export function SectionLabel({ children }: { children: string }) {
    return (
        <p className="px-3 pt-3 pb-1 text-xs font-medium text-muted-foreground">
            {children}
        </p>
    );
}

/** Bolds the part of an area name the visitor has typed so far. */
function MatchedText({ text, query }: { text: string; query: string }) {
    const needle = query.trim().toLowerCase();
    const index = needle ? text.toLowerCase().indexOf(needle) : -1;
    if (index < 0) return <>{text}</>;
    return (
        <>
            {text.slice(0, index)}
            <strong className="font-bold">{text.slice(index, index + needle.length)}</strong>
            {text.slice(index + needle.length)}
        </>
    );
}

type RowProps = { value: string; onSelect: () => void };

/** One option. The input keeps the focus; cmdk marks the active row with data-selected. */
function OptionRow({ value, onSelect, icon, title, subtitle }: RowProps & { icon: React.ReactNode; title: React.ReactNode; subtitle?: string }) {
    return (
        <CommandItem
            value={value}
            onSelect={onSelect}
            onMouseDown={(event) => event.preventDefault()}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors data-[selected=true]:bg-muted sm:min-h-10"
        >
            {icon}
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-foreground">{title}</span>
                {subtitle && <span className="block text-xs leading-snug text-muted-foreground">{subtitle}</span>}
            </span>
        </CommandItem>
    );
}

export function DetectRow({ value, onSelect, locating, problem }: RowProps & { locating: boolean; problem?: string }) {
    const Icon = problem ? FiAlertCircle : FiNavigation;
    return (
        <OptionRow
            value={value}
            onSelect={onSelect}
            icon={
                <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", problem ? "bg-warning/15 text-foreground" : "bg-muted text-foreground")}>
                    <Icon size={15} aria-hidden="true" />
                </span>
            }
            title={<span className="font-medium">{locating ? "Finding you…" : "Use my current location"}</span>}
            subtitle={problem ?? "Show the studios closest to you first"}
        />
    );
}

export function RecentRow({ value, onSelect, location }: RowProps & { location: BrowseLocation }) {
    return (
        <OptionRow
            value={value}
            onSelect={onSelect}
            icon={<FiClock size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />}
            title={location.label}
        />
    );
}

export function SuggestionRow({ value, onSelect, suggestion, query }: RowProps & { suggestion: AreaSuggestion; query: string }) {
    return (
        <OptionRow
            value={value}
            onSelect={onSelect}
            icon={<FiMapPin size={16} className="shrink-0 text-muted-foreground" aria-hidden="true" />}
            title={<MatchedText text={suggestion.main} query={query} />}
            subtitle={suggestion.secondary}
        />
    );
}

export function PopularAreaChips({
    areas,
    onSelect,
}: {
    areas: ReadonlyArray<{ label: string; secondary: string }>;
    onSelect: (label: string) => void;
}) {
    return (
        <div className="flex flex-wrap gap-1.5 px-3 pt-1 pb-3">
            {areas.map((area) => (
                <Tooltip key={area.label} content={area.secondary}>
                    <button
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => onSelect(area.label)}
                        className="min-h-11 rounded-full bg-muted/60 px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted sm:min-h-8"
                    >
                        {area.label}
                    </button>
                </Tooltip>
            ))}
        </div>
    );
}

/** Autocomplete failures: said in place, never in an alert. */
export function PickerNotice({ children }: { children: React.ReactNode }) {
    return <p className="px-3 py-2.5 text-[13px] text-muted-foreground">{children}</p>;
}
