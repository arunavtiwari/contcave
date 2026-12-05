"use client";

import { FiMapPin, FiX } from "react-icons/fi";
import { HiLocationMarker } from "react-icons/hi";

import BrowseResultLine from "@/components/listing/BrowseResultLine";
import FiltersButton from "@/components/listing/FiltersButton";
import SortMenu from "@/components/listing/SortMenu";
import Button from "@/components/ui/Button";
import Spinner from "@/components/ui/Spinner";
import { useBrowseLocation } from "@/hooks/useBrowseLocation";

export default function BrowseControlBar() {
    const { location, openPicker, clearLocation, detectState, cancelDetect } = useBrowseLocation();
    const locating = detectState === "locating";

    if (!location) {
        return (
            <div className="mb-6 flex items-center gap-2 md:hidden">
                {locating ? (
                    <Button
                        variant="outline"
                        size="md"
                        rounded
                        fit
                        onClick={cancelDetect}
                        className="min-w-0 flex-1 justify-between px-4 hover:bg-background"
                    >
                        <span className="flex min-w-0 items-center gap-2">
                            <Spinner />
                            <span className="truncate">Finding you…</span>
                        </span>
                        <span className="shrink-0 text-muted-foreground">Cancel</span>
                    </Button>
                ) : (
                    <Button
                        variant="outline"
                        size="md"
                        rounded
                        fit
                        onClick={openPicker}
                        className="min-w-0 flex-1 justify-start px-4 text-left"
                    >
                        <FiMapPin size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
                        <span className="truncate">Where&apos;s your shoot?</span>
                    </Button>
                )}
                <SortMenu compact />
                <FiltersButton compact />
            </div>
        );
    }

    return (
        <div className="sticky top-16 z-30 -mx-6 mb-6 border-b border-border bg-background px-6 py-2.5 md:hidden">
            <div className="flex items-center gap-2">
                <div className="flex h-11 min-w-0 flex-1 items-center rounded-full border border-foreground bg-background pl-4 pr-1 text-sm font-semibold text-foreground">
                    <Button
                        variant="ghost"
                        fit
                        onClick={openPicker}
                        aria-label={`Change location, now ${location.label}`}
                        className="h-auto min-w-0 flex-1 justify-start self-stretch rounded-none border-0 px-0 text-left font-semibold hover:bg-transparent"
                    >
                        <HiLocationMarker size={16} aria-hidden="true" className="shrink-0" />
                        <span className="truncate">{location.label}</span>
                    </Button>
                    <Button
                        variant="ghost"
                        icon={FiX}
                        onClick={clearLocation}
                        aria-label="Clear location"
                        className="size-9 shrink-0 rounded-full text-muted-foreground after:absolute after:-inset-1 after:content-[''] hover:text-foreground"
                    />
                </div>
                <SortMenu compact />
                <FiltersButton compact />
            </div>

            <BrowseResultLine />
        </div>
    );
}
