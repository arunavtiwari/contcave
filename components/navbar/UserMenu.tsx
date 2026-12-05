"use client";

import { Fragment, memo } from "react";
import { AiOutlineMenu } from "react-icons/ai";

import { accountMenuItems, useAccountAction } from "@/components/navbar/accountMenu";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import { SafeUser } from "@/types/user";

type Props = {
  currentUser?: SafeUser | null;
};

const UserMenu = memo(function UserMenu({ currentUser }: Props) {
  const runAction = useAccountAction();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label="Open user menu"
          variant="ghost"
          size="md"
          outline
          rounded
          className="size-11! sm:size-10! md:w-auto! md:h-11! px-0 md:px-2 flex items-center justify-center md:justify-start gap-3 transition-colors duration-200 border border-neutral-300! bg-background! hover:bg-muted active:transform-none!"
        >
          <AiOutlineMenu className="text-foreground shrink-0" />
          <div className="hidden md:block shrink-0">
            <Avatar src={currentUser?.image} />
          </div>
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent className="min-w-64 p-1.5">
        {accountMenuItems(currentUser).map(({ label, icon, href, action, destructive, group }) => (
          <Fragment key={label}>
            {group && <DropdownMenuSeparator />}
            <DropdownMenuItem
              href={href}
              onSelect={action ? () => runAction(action) : undefined}
              label={label}
              icon={icon}
              tone={destructive ? "destructive" : undefined}
              size="lg"
            />
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});

export default UserMenu;
