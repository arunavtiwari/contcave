"use client";

import { memo } from "react";

import Container from "@/components/layout/Container";
import Logo from "@/components/navbar/Logo";
import NotificationMenu from "@/components/navbar/NotificationMenu";
import UserMenu from "@/components/navbar/UserMenu";
import SpotlightTrigger from "@/components/search/SpotlightTrigger";
import { SafeUser } from "@/types/user";

type Props = {
  currentUser?: SafeUser | null;
};

const Navbar = memo(function Navbar({ currentUser }: Props) {
  return (
    <div className="fixed inset-x-0 top-0 w-full bg-background/70 backdrop-blur-md z-60 border-b border-border min-h-16 md:min-h-20">
      <div className="py-4">
        <Container>
          <div className="flex flex-row items-center justify-between gap-3 md:gap-6">
            <div className="shrink-0">
              <Logo />
            </div>
            <div className="flex min-w-0 flex-1 justify-center">
              <SpotlightTrigger />
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <NotificationMenu currentUser={currentUser} />
              <UserMenu currentUser={currentUser} />
            </div>
          </div>
        </Container>
      </div>
    </div>
  );
});

Navbar.displayName = "Navbar";

export default Navbar;
