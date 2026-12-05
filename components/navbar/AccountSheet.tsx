"use client";

import { accountMenuItems, useAccountAction } from "@/components/navbar/accountMenu";
import Avatar from "@/components/ui/Avatar";
import { ListRow } from "@/components/ui/ListGroup";
import Sheet, { SheetTitle } from "@/components/ui/Sheet";
import { cn } from "@/lib/utils";
import type { SafeUser } from "@/types/user";

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    currentUser?: SafeUser | null;
};

export default function AccountSheet({ open, onOpenChange, currentUser }: Props) {
    const runAction = useAccountAction();
    const close = () => onOpenChange(false);

    return (
        <Sheet open={open} onOpenChange={onOpenChange} className="top-auto max-h-[85dvh] pb-[env(safe-area-inset-bottom)] md:hidden">
            <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-border" />
            <div className="flex items-center gap-3 px-5 pb-3 pt-4">
                {currentUser && <Avatar src={currentUser.image} />}
                <SheetTitle className="truncate text-lg font-semibold text-foreground">
                    {currentUser?.name ?? "Your account"}
                </SheetTitle>
            </div>
            <ul className="overflow-y-auto pb-3">
                {accountMenuItems(currentUser).map(({ label, icon, href, action, destructive, group }) => (
                    <li key={label} className={cn(group && "mt-2 border-t border-border pt-2")}>
                        <ListRow
                            label={label}
                            icon={icon}
                            href={href}
                            destructive={destructive}
                            chevron={false}
                            className="min-h-14 px-5"
                            onClick={() => {
                                close();
                                if (!href && action) runAction(action);
                            }}
                        />
                    </li>
                ))}
            </ul>
        </Sheet>
    );
}
