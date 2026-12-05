"use client";

import { FiMapPin, FiX } from "react-icons/fi";
import { HiLocationMarker } from "react-icons/hi";

import FiltersButton from "@/components/listing/FiltersButton";
import SortMenu from "@/components/listing/SortMenu";
import Button from "@/components/ui/Button";
import Spinner from "@/components/ui/Spinner";
import { useBrowseLocation } from "@/hooks/useBrowseLocation";
import { cn } from "@/lib/utils";

const PILL = "flex h-11 min-w-0 flex-1 items-center rounded-full border bg-background text-sm";

function LocationPill() {
    const { location, openPicker, clearLocation, detectState, cancelDetect } = useBrowseLocation();

    if (detectState === "locating") {
        return (
            <Button variant="ghost" fit onClick={cancelDetect} className={cn(PILL, "justify-between border-border px-4 font-medium hover:bg-background")}>
                <span className="flex min-w-0 items-center gap-2">
                    <Spinner />
                    <span className="truncate">Finding you…</span>
                </span>
                <span className="shrink-0 text-muted-foreground">Cancel</span>
            </Button>
        );
    }

    if (!location) {
        return (
            <Button variant="ghost" fit onClick={openPicker} className={cn(PILL, "justify-start gap-2 border-border px-4 text-left font-medium hover:bg-background")}>
                <FiMapPin size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
                <span className="truncate">Where&apos;s your shoot?</span>
            </Button>
        );
    }

    return (
        <div className={cn(PILL, "border-foreground pl-4 pr-1 font-semibold text-foreground")}>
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
    );
}

export default function BrowseControlBar() {
    return (
        <div className="sticky top-(--nav-h) z-30 -mx-6 bg-background px-6 pb-2 pt-3 md:hidden">
            <div className="flex items-center gap-2">
                <LocationPill />
                <SortMenu compact />
                <FiltersButton compact />
            </div>
        </div>
    );
}
