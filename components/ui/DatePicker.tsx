"use client";

import { format, isAfter, isBefore, isValid, parseISO, startOfDay, startOfToday } from "date-fns";
import * as React from "react";
import { FiCalendar } from "react-icons/fi";

import Button from "@/components/ui/Button";
import Calendar from "@/components/ui/Calendar";
import FormField, { fieldDescribedBy } from "@/components/ui/FormField";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { cn } from "@/lib/utils";

export interface DatePickerProps {
  id?: string;
  label?: string;
  description?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  value?: string | Date | null;
  onChange?: (dateString: string, date: Date | null) => void;
  minDate?: Date;
  maxDate?: Date;
  placeholder?: string;
  className?: string;
  size?: "sm" | "md" | "lg";
}

function parseDateValue(val: string | Date | null | undefined): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isValid(val) ? val : null;
  const parsed = parseISO(val);
  return isValid(parsed) ? parsed : null;
}

const HEIGHT = {
  sm: "h-10 text-sm",
  md: "h-11 text-sm",
  lg: "h-12 text-base",
};

export default function DatePicker({
  id,
  label,
  description,
  error,
  required,
  disabled,
  value,
  onChange,
  minDate,
  maxDate,
  placeholder = "Pick a date",
  className,
  size = "sm",
}: DatePickerProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const selectedDate = React.useMemo(() => parseDateValue(value), [value]);
  const today = startOfToday();
  const todayOutOfRange = Boolean((minDate && isBefore(today, startOfDay(minDate))) || (maxDate && isAfter(today, startOfDay(maxDate))));

  const select = (day: Date) => {
    if (disabled) return;
    onChange?.(format(day, "yyyy-MM-dd"), day);
    setIsOpen(false);
  };

  return (
    <FormField id={id} label={label} description={description} error={error} required={required}>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            disabled={disabled}
            aria-describedby={fieldDescribedBy(id, { description, error })}
            className={cn(
              "flex w-full items-center justify-between gap-2.5 rounded-xl border border-border bg-background px-3.5 text-left transition-colors duration-150 select-none focus-visible:outline-none focus-visible:border-foreground",
              HEIGHT[size],
              error && "border-destructive text-danger-text",
              disabled && "cursor-not-allowed opacity-50",
              !disabled && "hover:border-foreground/40",
              isOpen && "border-foreground",
              className
            )}
          >
            <span className="flex min-w-0 items-center gap-2.5 truncate">
              <FiCalendar aria-hidden="true" className="shrink-0 text-muted-foreground" size={15} />
              <span className={cn("truncate", !selectedDate && "text-muted-foreground")}>
                {selectedDate ? format(selectedDate, "dd MMM yyyy") : placeholder}
              </span>
            </span>
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          aria-label={label ?? "Choose a date"}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            event.currentTarget instanceof HTMLElement &&
              event.currentTarget.querySelector<HTMLButtonElement>('[role="grid"] button[tabindex="0"]')?.focus();
          }}
          className="w-[min(22rem,calc(100vw-2rem))] rounded-xl p-2 pointer-fine:w-72 pointer-fine:p-3.5"
        >
          <Calendar selected={selectedDate} onSelect={select} minDate={minDate} maxDate={maxDate} disabled={disabled} />
          <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
            <Button variant="link" tone="muted" label="Today" disabled={todayOutOfRange} onClick={() => select(today)} className="text-xs text-foreground" />
            <Button variant="link" tone="muted" label="Close" onClick={() => setIsOpen(false)} className="text-xs" />
          </div>
        </PopoverContent>
      </Popover>
    </FormField>
  );
}
