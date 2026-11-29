"use client";

import { signIn } from "next-auth/react";
import { FcGoogle } from "react-icons/fc";

import Button from "@/components/ui/Button";
import Divider from "@/components/ui/Divider";

type AuthLink = { prompt: string; label: string; onClick: () => void };

export default function AuthFooter({ links }: { links: AuthLink[] }) {
  return (
    <div className="flex flex-col gap-4">
      <Divider />
      <Button outline rounded label="Continue with Google" icon={FcGoogle} onClick={() => signIn("google")} />
      {links.map((link) => (
        <p key={link.label} className="text-center text-sm text-muted-foreground">
          {link.prompt}{" "}
          <Button variant="link" label={link.label} onClick={link.onClick} className="inline-flex" />
        </p>
      ))}
    </div>
  );
}
