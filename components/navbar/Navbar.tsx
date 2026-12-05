"use client";

import { memo } from "react";

import Container from "@/components/layout/Container";
import Logo from "@/components/navbar/Logo";
import NotificationMenu from "@/components/navbar/NotificationMenu";
import UserMenu from "@/components/navbar/UserMenu";
import SpotlightTrigger from "@/components/search/SpotlightTrigger";
import LiquidGlass from "@/components/ui/LiquidGlass";
import { cn } from "@/lib/utils";
import { SafeUser } from "@/types/user";

type Props = {
  currentUser?: SafeUser | null;
};

const Navbar = memo(function Navbar({ currentUser }: Props) {
  return (
    <LiquidGlass data-site-header className="fixed inset-x-0 top-0 w-full z-60 border-b border-foreground/10 min-h-16 max-md:flex max-md:items-center md:min-h-20">
      <div className="w-full py-2 md:py-4">
        <Container>
          <div className="flex flex-row items-center justify-between gap-3 md:gap-6">
            <div className="shrink-0">
              <Logo />
            </div>
            <div className="flex min-w-0 flex-1 justify-center">
              <SpotlightTrigger />
            </div>
            <div className={cn("flex shrink-0 items-center gap-3", !currentUser && "max-md:hidden")}>
              <NotificationMenu currentUser={currentUser} />
              <div className="hidden md:block">
                <UserMenu currentUser={currentUser} />
              </div>
            </div>
          </div>
        </Container>
      </div>
    </LiquidGlass>
  );
});

Navbar.displayName = "Navbar";

export default Navbar;
