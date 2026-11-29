import type { ReactNode } from "react";
import type { IconType } from "react-icons";

import { cn } from "@/lib/utils";

export type IconListItem = {
    key: string;
    icon: IconType;
    label: ReactNode;
    action?: ReactNode;
    id?: string;
};

type Props = {
    items: IconListItem[];
    label?: string;
    className?: string;
};

export default function IconList({ items, label, className }: Props) {
    return (
        <ul aria-label={label} className={cn("grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2", className)}>
            {items.map(({ key, icon: Icon, label: text, action, id }) => (
                <li key={key} id={id} className="flex min-h-10 scroll-mt-28 items-center gap-3">
                    <Icon size={20} aria-hidden="true" className="shrink-0 text-muted-foreground" />
                    <span className="line-clamp-2 min-w-0 flex-1 text-sm font-medium text-foreground">{text}</span>
                    {action && <span className="shrink-0">{action}</span>}
                </li>
            ))}
        </ul>
    );
}
