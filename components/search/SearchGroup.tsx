import { CommandGroup } from "cmdk";
import type { ReactNode } from "react";

import Button from "@/components/ui/Button";

type SearchGroupProps = {
    label?: string;
    action?: { label: string; onClick: () => void };
    children: ReactNode;
};

/** A soft panel of search rows with its heading and an optional action beside it. */
export default function SearchGroup({ label, action, children }: SearchGroupProps) {
    return (
        <CommandGroup
            heading={label && <span className="block truncate px-2.5 pb-2 pt-3 text-[13px] leading-4 text-foreground/70">{label}</span>}
            className="relative rounded-xl bg-muted p-1"
        >
            {action && (
                <Button
                    label={action.label}
                    variant="ghost"
                    fit
                    onClick={action.onClick}
                    className="absolute right-1 top-1 h-9 px-2.5 text-[13px] text-foreground/70 hover:bg-transparent hover:text-foreground"
                />
            )}
            {children}
        </CommandGroup>
    );
}
