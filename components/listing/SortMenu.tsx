"use client";

import { FiChevronDown } from "react-icons/fi";

import Button from "@/components/ui/Button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import { useBrowseLocation } from "@/hooks/useBrowseLocation";
import {
    BROWSE_SORT_LABELS,
    BROWSE_SORT_SHORT_LABELS,
    BROWSE_SORTS,
    DEFAULT_BROWSE_SORT,
    parseBrowseSort,
    SORT_NEEDS_LOCATION,
} from "@/lib/listing/browseSort";
import { cn } from "@/lib/utils";

export default function SortMenu({ compact = false }: { compact?: boolean }) {
    const { sort, setSort, location } = useBrowseLocation();
    const isDefault = sort === DEFAULT_BROWSE_SORT;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="outline"
                    rounded
                    fit
                    className={cn(
                        "group shrink-0 gap-1.5 hover:bg-background",
                        compact ? "h-11" : "h-12",
                        isDefault ? "border-border" : "border-foreground"
                    )}
                >
                    <span className="whitespace-nowrap">
                        {compact ? BROWSE_SORT_SHORT_LABELS[sort] : `Sort: ${BROWSE_SORT_LABELS[sort]}`}
                    </span>
                    <FiChevronDown size={15} aria-hidden="true" className="transition group-data-[state=open]:rotate-180" />
                </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent surface="solid" sideOffset={6} aria-label="Sort studios" className="w-64">
                <DropdownMenuRadioGroup value={sort} onValueChange={(value) => setSort(parseBrowseSort(value))}>
                    {BROWSE_SORTS.map((option) => (
                        <DropdownMenuRadioItem
                            key={option}
                            value={option}
                            label={BROWSE_SORT_LABELS[option]}
                            hint={SORT_NEEDS_LOCATION.has(option) && !location ? "Pick a location first" : undefined}
                        />
                    ))}
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
