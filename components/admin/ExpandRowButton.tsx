import { FiChevronRight } from "react-icons/fi";

import { cn } from "@/lib/utils";

type Props = { open: boolean; controls: string; subject: string; onToggle: () => void };

export default function ExpandRowButton({ open, controls, subject, onToggle }: Props) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      aria-label={`${open ? "Hide" : "Show"} ${subject}`}
      className="flex size-8 items-center justify-center rounded-md border border-transparent text-muted-foreground outline-none focus-visible:border-foreground pointer-coarse:size-11"
    >
      <FiChevronRight size={16} aria-hidden="true" className={cn("transition-transform", open && "rotate-90")} />
    </button>
  );
}
