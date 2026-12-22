"use client";

import { useState } from "react";
import { FiChevronDown, FiChevronUp } from "react-icons/fi";

import Button from "@/components/ui/Button";
import SafeHtml from "@/components/ui/SafeHtml";
import { cn } from "@/lib/utils";

export default function ListingDescription({ html, shouldTruncate }: { html: string; shouldTruncate: boolean }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const toggleExpand = () => setIsExpanded((prev) => !prev);

  return (
    <div className="text-base font-normal">
      <div
        className={cn(
          "relative transition-all duration-300",
          !isExpanded && shouldTruncate && "max-h-36 overflow-hidden mask-[linear-gradient(to_bottom,black_60%,transparent)]"
        )}
      >
        <SafeHtml html={html} />
      </div>

      {shouldTruncate && (
        <Button variant="link" size="sm" className="mt-2 gap-1" onClick={toggleExpand}>
          <span>{isExpanded ? "Show less" : "Show more"}</span>
          {isExpanded ? <FiChevronUp className="size-4" /> : <FiChevronDown className="size-4" />}
        </Button>
      )}
    </div>
  );
}
