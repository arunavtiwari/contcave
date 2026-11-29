import type { ReactNode } from "react";
import type { IconType } from "react-icons";

import { cn } from "@/lib/utils";

type IconListItem = {
    key: string;
    icon: IconType;
    label: ReactNode;
    action?: ReactNode;
    id?: string;
};

/** How many items a section shows before its "Show all" button. */
export const ICON_LIST_PREVIEW = 10;

type Props = {
    items: IconListItem[];
    label?: string;
    className?: string;
};

/** Icon + label grid for what a studio has (amenities, equipment), Airbnb "What this place offers" style. */
export default function IconList({ items, label, className }: Props) {
    return (
        <ul aria-label={label} className={cn("grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2", className)}>
            {items.map(({ key, icon: Icon, label: text, action, id }) => (
                <li key={key} id={id} className="flex min-h-11 scroll-mt-28 items-center gap-4">
                    <Icon size={22} aria-hidden="true" className="shrink-0 text-foreground" />
                    <span className="line-clamp-2 min-w-0 flex-1 text-base text-foreground">{text}</span>
                    {action && <span className="shrink-0">{action}</span>}
                </li>
            ))}
        </ul>
    );
}
