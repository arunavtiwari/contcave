"use client";

import { CommandGroup, CommandList } from "cmdk";

import {
    DetectRow,
    PickerNotice,
    type PickerRow,
    PopularAreaChips,
    RecentRow,
    rowKey,
    SectionLabel,
    SuggestionRow,
} from "@/components/listing/LocationPickerRows";
import ShimmerText from "@/components/ui/ShimmerText";
import type { DetectState } from "@/hooks/useBrowseLocation";

type Props = {
    rows: PickerRow[];
    pick: (row: PickerRow) => void;
    pickPopular: (label: string) => void;
    popularAreas: ReadonlyArray<{ label: string; secondary: string }>;
    query: string;
    typing: boolean;
    searching: boolean;
    suggestionsFailed: boolean;
    detectState: DetectState;
};

const DETECT_PROBLEMS: Partial<Record<DetectState, string>> = {
    denied: "Location is blocked in your browser. Type an area.",
    unavailable: "We couldn't find you. Type an area instead.",
};

/**
 * The picker's list. Rendered inside the desktop dropdown and the mobile sheet alike, within the
 * caller's cmdk Command; the surrounding chrome and the input belong to those.
 */
export default function LocationPickerBody({
    rows,
    pick,
    pickPopular,
    popularAreas,
    query,
    typing,
    searching,
    suggestionsFailed,
    detectState,
}: Props) {
    const detectProblem = DETECT_PROBLEMS[detectState];
    const [detect, ...areas] = rows;
    const noAreasFound = typing && !searching && !suggestionsFailed && areas.length === 0;

    return (
        <div className="p-1.5">
            <CommandList label="Areas">
                {detect && (
                    <DetectRow value={rowKey(detect)} onSelect={() => pick(detect)} locating={detectState === "locating"} problem={detectProblem} />
                )}
                {areas.length > 0 && (
                    <CommandGroup heading={<SectionLabel>{typing ? "Areas" : "Recent"}</SectionLabel>}>
                        {areas.map((row) =>
                            row.kind === "recent" ? (
                                <RecentRow key={rowKey(row)} value={rowKey(row)} onSelect={() => pick(row)} location={row.location} />
                            ) : row.kind === "suggestion" ? (
                                <SuggestionRow key={rowKey(row)} value={rowKey(row)} onSelect={() => pick(row)} suggestion={row.suggestion} query={query} />
                            ) : null
                        )}
                    </CommandGroup>
                )}
            </CommandList>

            {suggestionsFailed && <PickerNotice>Couldn&apos;t load suggestions. Try again.</PickerNotice>}

            {searching && areas.length === 0 && (
                <PickerNotice>
                    <ShimmerText>Searching…</ShimmerText>
                </PickerNotice>
            )}

            {noAreasFound && (
                <PickerNotice>No areas match &ldquo;{query.trim()}&rdquo;.</PickerNotice>
            )}

            {!typing && (
                <>
                    <SectionLabel>Popular areas</SectionLabel>
                    <PopularAreaChips areas={popularAreas} onSelect={pickPopular} />
                </>
            )}
        </div>
    );
}
