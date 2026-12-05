"use client";

import { FiChevronDown } from "react-icons/fi";
import { LuArrowDownUp } from "react-icons/lu";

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
                {compact ? (
                    <Button
                        variant="outline"
                        size="md"
                        rounded
                        icon={LuArrowDownUp}
                        aria-label={`Sort: ${BROWSE_SORT_LABELS[sort]}`}
                        className={cn("shrink-0 hover:bg-background", isDefault ? "border-border" : "border-foreground")}
                    />
                ) : (
                    <Button
                        variant="outline"
                        rounded
                        fit
                        className={cn("group h-10 shrink-0 gap-1.5 hover:bg-background", isDefault ? "border-border" : "border-foreground")}
                    >
                        <span className="whitespace-nowrap">Sort: {BROWSE_SORT_LABELS[sort]}</span>
                        <FiChevronDown size={15} aria-hidden="true" className="transition group-data-[state=open]:rotate-180" />
                    </Button>
                )}
            </DropdownMenuTrigger>

            <DropdownMenuContent aria-label="Sort studios" className="w-64">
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
