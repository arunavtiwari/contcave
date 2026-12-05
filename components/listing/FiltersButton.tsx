"use client";

import { FiSliders } from "react-icons/fi";

import Button from "@/components/ui/Button";
import { useActiveFilterCount } from "@/hooks/useActiveFilterCount";
import useUIStore from "@/hooks/useUIStore";
import { cn } from "@/lib/utils";

const COUNT = "inline-flex size-4 items-center justify-center rounded-full bg-foreground text-[10px] font-bold leading-none text-background";

export default function FiltersButton({ compact = false, className }: { compact?: boolean; className?: string }) {
  const onOpen = useUIStore((state) => state.onOpen);
  const count = useActiveFilterCount();

  if (compact) {
    return (
      <Button
        variant="outline"
        size="md"
        rounded
        isIconOnly
        icon={FiSliders}
        aria-label={count > 0 ? `Filters, ${count} applied` : "Filters"}
        onClick={() => onOpen("filter")}
        className={cn("shrink-0 hover:bg-background", count > 0 ? "border-foreground" : "border-border", className)}
      >
        {count > 0 && <span className={cn(COUNT, "absolute -right-0.5 -top-0.5")}>{count}</span>}
      </Button>
    );
  }

  return (
    <Button
      label="Filters"
      icon={FiSliders}
      variant="ghost"
      size="sm"
      fit
      onClick={() => onOpen("filter")}
      className={cn("bg-muted border border-border hover:bg-muted/80 h-11 sm:h-9 px-3 gap-1.5 font-medium", className)}
    >
      {count > 0 && <span className={cn(COUNT, "ml-0.5")}>{count}</span>}
    </Button>
  );
}
