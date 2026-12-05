"use client";

import { addMonths, endOfMonth, format, isAfter, isBefore, startOfDay, startOfMonth, subMonths } from "date-fns";
import { type ComponentProps, useState } from "react";
import { type DayButton, DayPicker, type Matcher } from "react-day-picker";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";

import Button from "@/components/ui/Button";
import { cn } from "@/lib/utils";

export interface CalendarProps {
  selected: Date | null;
  onSelect: (day: Date) => void;
  minDate?: Date;
  maxDate?: Date;
  isDateDisabled?: (day: Date) => boolean;
  disabled?: boolean;
  className?: string;
}

const LABELS = {
  labelGrid: (date: Date) => format(date, "MMMM yyyy"),
  labelDayButton: (date: Date) => format(date, "EEEE d MMMM yyyy"),
};

const FORMATTERS = {
  formatWeekdayName: (date: Date) => format(date, "EEEEEE"),
};

const CLASS_NAMES = {
  month_caption: "hidden",
  month_grid: "mt-2 w-full",
  weekdays: "grid grid-cols-7 pb-1 text-center",
  weekday: "text-[11px] font-medium text-muted-foreground",
  week: "grid grid-cols-7",
  day: "p-px",
};

function CalendarDayButton({ day, modifiers, className, ...props }: ComponentProps<typeof DayButton>) {
  return (
    <button
      {...props}
      className={cn(
        className,
        "flex h-11 w-full items-center justify-center rounded-lg border border-transparent text-sm transition-colors focus-visible:outline-none focus-visible:border-foreground pointer-fine:h-9 pointer-fine:text-xs",
        modifiers.outside && "text-muted-foreground/40",
        !modifiers.outside && !modifiers.selected && "text-foreground hover:bg-muted",
        modifiers.today && !modifiers.selected && "border-foreground/30 font-semibold",
        modifiers.selected && "bg-foreground text-background font-semibold hover:bg-neutral-800 focus-visible:border-neutral-500",
        modifiers.disabled && "cursor-not-allowed opacity-30 hover:bg-transparent"
      )}
    >
      {format(day.date, "d")}
    </button>
  );
}

const COMPONENTS = { DayButton: CalendarDayButton };

/**
 * shadcn's Calendar: react-day-picker for the month grid, keyboard and labels, with our look.
 * Inline (studio timings) or inside DatePicker's popover. The header (month and arrows in one row)
 * is ours, because DayPicker's start and end months would hide the faded days of the neighbouring months.
 */
export default function Calendar({ selected, onSelect, minDate, maxDate, isDateDisabled, disabled, className }: CalendarProps) {
  const min = minDate && startOfDay(minDate);
  const max = maxDate && startOfDay(maxDate);
  const clamp = (day: Date) => (min && isBefore(day, min) ? min : max && isAfter(day, max) ? max : day);

  const [month, setMonth] = useState(() => startOfMonth(clamp(startOfDay(selected ?? new Date()))));
  const [prevSelected, setPrevSelected] = useState(selected);
  if (selected !== prevSelected) {
    setPrevSelected(selected);
    if (selected) setMonth(startOfMonth(selected));
  }

  const prevMonth = subMonths(month, 1);
  const nextMonth = addMonths(month, 1);
  const canGoBack = !min || !isBefore(endOfMonth(prevMonth), min);
  const canGoForward = !max || !isAfter(nextMonth, max);

  const disabledDays: Matcher[] = disabled
    ? [true]
    : [...(min ? [{ before: min }] : []), ...(max ? [{ after: max }] : []), ...(isDateDisabled ? [isDateDisabled] : [])];

  return (
    <div className={cn("select-none", className)}>
      <div className="flex items-center justify-between border-b border-border pb-3">
        <span className="pl-1.5 text-sm font-semibold text-foreground" aria-live="polite">
          {format(month, "MMMM yyyy")}
        </span>
        <div className="flex items-center gap-1">
          <Button
            isIconOnly
            outline
            icon={FiChevronLeft}
            aria-label="Previous month"
            disabled={!canGoBack}
            onClick={() => setMonth(prevMonth)}
            className="text-muted-foreground hover:text-foreground"
          />
          <Button
            isIconOnly
            outline
            icon={FiChevronRight}
            aria-label="Next month"
            disabled={!canGoForward}
            onClick={() => setMonth(nextMonth)}
            className="text-muted-foreground hover:text-foreground"
          />
        </div>
      </div>
      <DayPicker
        mode="single"
        required
        selected={selected ?? undefined}
        onSelect={onSelect}
        month={month}
        onMonthChange={setMonth}
        hideNavigation
        disabled={disabledDays}
        showOutsideDays
        labels={LABELS}
        formatters={FORMATTERS}
        classNames={CLASS_NAMES}
        components={COMPONENTS}
      />
    </div>
  );
}
