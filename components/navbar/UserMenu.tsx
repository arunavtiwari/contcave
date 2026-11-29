"use client";

import { signOut } from "next-auth/react";
import { memo } from "react";
import { AiOutlineMenu } from "react-icons/ai";
import {
  FiCalendar,
  FiHeart,
  FiLogIn,
  FiLogOut,
  FiPlusCircle,
  FiUser,
  FiUserCheck,
  FiUserPlus,
} from "react-icons/fi";
import { MdApartment } from "react-icons/md";

import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import useUIStore from "@/hooks/useUIStore";
import { isOwner } from "@/lib/user/permissions";
import { SafeUser } from "@/types/user";

type Props = {
  currentUser?: SafeUser | null;
};

const UserMenu = memo(function UserMenu({ currentUser }: Props) {
  const uiStore = useUIStore();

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
            {currentUser ? (
              <>
                <DropdownMenuItem href="/dashboard/bookings" label="My Bookings" icon={FiCalendar} size="lg" />
                <DropdownMenuItem href="/dashboard/favorites" label="My Favorites" icon={FiHeart} size="lg" />
                {isOwner(currentUser.role) && (
                  <>
                    <DropdownMenuItem href="/dashboard/reservations" label="Customer Reservations" icon={FiUserCheck} size="lg" />
                    <DropdownMenuItem href="/dashboard/properties" label="My Properties" icon={MdApartment} size="lg" />
                    <DropdownMenuItem onSelect={() => uiStore.onOpen("rent")} label="List your space" icon={FiPlusCircle} size="lg" />
                  </>
                )}
                <DropdownMenuItem href="/dashboard/profile" label="My Profile" icon={FiUser} size="lg" />
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => signOut({ callbackUrl: "/" })} label="Log out" icon={FiLogOut} tone="destructive" size="lg" />
              </>
            ) : (
              <>
                <DropdownMenuItem onSelect={() => uiStore.onOpen("login")} label="Log in" icon={FiLogIn} size="lg" />
                <DropdownMenuItem onSelect={() => uiStore.onOpen("register")} label="Sign up" icon={FiUserPlus} size="lg" />
              </>
            )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});

export default UserMenu;
