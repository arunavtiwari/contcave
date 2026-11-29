import type { IconType } from "react-icons";
import { FiMoreVertical } from "react-icons/fi";

import Button from "@/components/ui/Button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/DropdownMenu";

export type RowAction = {
    label: string;
    icon?: IconType;
    href?: string;
    onSelect?: () => void;
    destructive?: boolean;
};

type Props = {
    ariaLabel: string;
    actions: RowAction[];
    emptyTooltip?: string;
    disabled?: boolean;
};

/** The one "⋯" menu for a table row's actions; destructive actions sit last, after a separator. */
export default function RowActions({ ariaLabel, actions, emptyTooltip, disabled }: Props) {
    const isEmpty = actions.length === 0;
    const trigger = (
        <Button
            icon={FiMoreVertical}
            isIconOnly
            outline
            aria-label={ariaLabel}
            disabled={disabled && !isEmpty}
            aria-disabled={isEmpty || undefined}
            tooltip={isEmpty ? emptyTooltip : undefined}
        />
    );
    if (isEmpty) return trigger;

    const regular = actions.filter((action) => !action.destructive);
    const destructive = actions.filter((action) => action.destructive);
    const item = (action: RowAction) => (
        <DropdownMenuItem
            key={action.label}
            size="sm"
            icon={action.icon}
            label={action.label}
            href={action.href}
            onSelect={action.onSelect}
            tone={action.destructive ? "destructive" : "default"}
        />
    );

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
            <DropdownMenuContent className="min-w-56">
                {regular.map(item)}
                {regular.length > 0 && destructive.length > 0 && <DropdownMenuSeparator />}
                {destructive.map(item)}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
