import { FiLayers } from "react-icons/fi";

import Button from "@/components/ui/Button";
import Checkbox from "@/components/ui/Checkbox";
import type { AdminStudioOption } from "@/lib/admin/offlineBooking";
import { cn, formatINR } from "@/lib/utils";

type Props = {
  studio: AdminStudioOption;
  selectedSetIds: string[];
  disabled: boolean;
  onChange: (setIds: string[]) => void;
};

export default function SetsPicker({ studio, selectedSetIds, disabled, onChange }: Props) {
  const toggleSet = (setId: string) =>
    onChange(selectedSetIds.includes(setId) ? selectedSetIds.filter((id) => id !== setId) : [...selectedSetIds, setId]);

  return (
    <div className="rounded-xl border border-border/80 bg-background/60 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <FiLayers size={14} className="text-primary" />
          <span>Select sets for this booking</span>
          <span className="text-muted-foreground font-normal">
            ({selectedSetIds.length} of {studio.sets.length} selected)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="link" size="sm" className="text-[11px] text-primary hover:text-primary/70" onClick={() => onChange(studio.sets.map((set) => set.id))} disabled={disabled} label="Entire studio (all sets)" />
          <span className="text-muted-foreground text-xs">•</span>
          <Button variant="link" size="sm" className="text-[11px] text-muted-foreground hover:text-foreground" onClick={() => onChange([])} disabled={disabled} label="Clear" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
        {studio.sets.map((set) => {
          const isSelected = selectedSetIds.includes(set.id);
          const displayRate = studio.setsHaveSamePrice && studio.unifiedSetPrice ? studio.unifiedSetPrice : set.price;

          return (
            <label
              key={set.id}
              htmlFor={`set-${set.id}`}
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg border p-2.5 cursor-pointer transition-colors select-none text-xs",
                isSelected
                  ? "border-primary bg-primary/5 text-foreground font-medium"
                  : "border-border bg-background text-muted-foreground hover:border-foreground/30"
              )}
            >
              <div className="flex items-center gap-2 truncate">
                <Checkbox
                  id={`set-${set.id}`}
                  checked={isSelected}
                  onCheckedChange={() => toggleSet(set.id)}
                  disabled={disabled}
                />
                <span className="truncate">{set.name}</span>
              </div>
              <span className="shrink-0 text-[11px] text-muted-foreground font-mono">
                {formatINR(displayRate)}/hr
              </span>
            </label>
          );
        })}
      </div>
      <p className="text-[11px] text-muted-foreground">
        Sets selection automatically suggests the booking rate, but the final price remains fully editable below.
      </p>
    </div>
  );
}
