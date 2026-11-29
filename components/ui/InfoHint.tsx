"use client";

import { FiInfo } from "react-icons/fi";

import Tooltip from "@/components/ui/Tooltip";

type InfoHintProps = {
  label: string;
  children: React.ReactNode;
};

export default function InfoHint({ label, children }: InfoHintProps) {
  return (
    <Tooltip content={children} align="start" openOnTap>
      <button
        type="button"
        aria-label={`About ${label.toLowerCase()}`}
        className="inline-flex size-6 shrink-0 cursor-help items-center justify-center rounded-full border border-transparent text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:border-foreground"
      >
        <FiInfo size={14} aria-hidden="true" />
      </button>
    </Tooltip>
  );
}
