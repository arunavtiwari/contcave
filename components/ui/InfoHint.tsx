"use client";

import { FiInfo } from "react-icons/fi";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";

type InfoHintProps = {
  label: string;
  children: React.ReactNode;
};

/** A toggletip: the hint opens on tap, click or keyboard, so it works on phones too. */
export default function InfoHint({ label, children }: InfoHintProps) {
  return (
    <Popover>
      <PopoverTrigger
        type="button"
        aria-label={`About ${label.toLowerCase()}`}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-transparent text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:border-foreground"
      >
        <FiInfo size={14} aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="max-w-64 px-3 py-2 text-xs leading-5 text-foreground">
        {children}
      </PopoverContent>
    </Popover>
  );
}
