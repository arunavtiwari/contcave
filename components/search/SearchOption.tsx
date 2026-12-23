"use client";

import { CommandItem } from "cmdk";
import type { ComponentPropsWithoutRef } from "react";

import { cn } from "@/lib/utils";

type SearchOptionProps = Omit<ComponentPropsWithoutRef<typeof CommandItem>, "value" | "onSelect"> & {
    value: string;
    onSelect: () => void;
};

/** One row in the search palette. cmdk marks the active row `data-selected`; pressing keeps focus in the input. */
export default function SearchOption({ className, ...props }: SearchOptionProps) {
    return (
        <CommandItem
            onMouseDown={(event) => event.preventDefault()}
            className={cn("group flex min-h-14 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 transition-colors data-[selected=true]:bg-neutral-200/80", className)}
            {...props}
        />
    );
}
