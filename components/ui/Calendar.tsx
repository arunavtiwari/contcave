"use client";

import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isAfter,
  isBefore,
  isSameDay,
  isSameMonth,
  isToday,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import * as React from "react";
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

const WEEKDAYS = [
  ["Su", "Sunday"],
  ["Mo", "Monday"],
  ["Tu", "Tuesday"],
  ["We", "Wednesday"],
  ["Th", "Thursday"],
  ["Fr", "Friday"],
  ["Sa", "Saturday"],
] as const;

const KEY_MOVES: Record<string, (day: Date) => Date> = {
  ArrowLeft: (day) => addDays(day, -1),
  ArrowRight: (day) => addDays(day, 1),
  ArrowUp: (day) => addDays(day, -7),
  ArrowDown: (day) => addDays(day, 7),
  Home: (day) => startOfWeek(day),
  End: (day) => startOfDay(endOfWeek(day)),
  PageUp: (day) => subMonths(day, 1),
  PageDown: (day) => addMonths(day, 1),
};

const dayKey = (day: Date) => format(day, "yyyy-MM-dd");

/** The one month grid: inline (studio timings) or inside DatePicker's popover. Keyboard follows the WAI-ARIA date grid pattern. */
export default function Calendar({ selected, onSelect, minDate, maxDate, isDateDisabled, disabled, className }: CalendarProps) {
  const gridRef = React.useRef<HTMLDivElement>(null);
  const focusPending = React.useRef(false);
  const monthLabelId = React.useId();

  const min = minDate && startOfDay(minDate);
  const max = maxDate && startOfDay(maxDate);
  const isOutOfRange = (day: Date) => Boolean((min && isBefore(day, min)) || (max && isAfter(day, max)));
  const clampDay = (day: Date) => (min && isBefore(day, min) ? min : max && isAfter(day, max) ? max : day);
  const isUnavailable = (day: Date) => Boolean(disabled || isOutOfRange(day) || isDateDisabled?.(day));

  const [focusedDate, setFocusedDate] = React.useState<Date>(() => clampDay(startOfDay(selected ?? new Date())));

  const [prevSelected, setPrevSelected] = React.useState(selected);
  if (selected !== prevSelected) {
    setPrevSelected(selected);
    if (selected) setFocusedDate(startOfDay(selected));
  }

  React.useEffect(() => {
    if (!focusPending.current) return;
    focusPending.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${dayKey(focusedDate)}"]`)?.focus();
  }, [focusedDate]);

  const monthStart = startOfMonth(focusedDate);
  const days = eachDayOfInterval({ start: startOfWeek(monthStart), end: endOfWeek(endOfMonth(monthStart)) });
  const weeks = Array.from({ length: days.length / 7 }, (_, week) => days.slice(week * 7, week * 7 + 7));
  const prevMonth = subMonths(monthStart, 1);
  const nextMonth = addMonths(monthStart, 1);
  const canGoBack = !min || !isBefore(endOfMonth(prevMonth), min);
  const canGoForward = !max || !isAfter(nextMonth, max);

  const onGridKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const move = KEY_MOVES[event.key];
    if (!move) return;
    event.preventDefault();
    focusPending.current = true;
    setFocusedDate(clampDay(move(focusedDate)));
  };

  return (
    <div className={cn("select-none", className)}>
      <div className="flex items-center justify-between border-b border-border pb-3">
        <span id={monthLabelId} className="pl-1.5 text-sm font-semibold text-foreground" aria-live="polite">
          {format(monthStart, "MMMM yyyy")}
        </span>
        <div className="flex items-center gap-1">
          <Button
            isIconOnly
            outline
            icon={FiChevronLeft}
            aria-label="Previous month"
            disabled={!canGoBack}
            onClick={() => setFocusedDate(clampDay(prevMonth))}
            className="text-muted-foreground hover:text-foreground"
          />
          <Button
            isIconOnly
            outline
            icon={FiChevronRight}
            aria-label="Next month"
            disabled={!canGoForward}
            onClick={() => setFocusedDate(clampDay(nextMonth))}
            className="text-muted-foreground hover:text-foreground"
          />
        </div>
      </div>

      <div ref={gridRef} role="grid" aria-labelledby={monthLabelId} onKeyDown={onGridKeyDown} className="pt-2">
        <div role="row" className="grid grid-cols-7 pb-1 text-center">
          {WEEKDAYS.map(([short, long]) => (
            <span key={short} role="columnheader" aria-label={long} className="text-[11px] font-medium text-muted-foreground">
              {short}
            </span>
          ))}
        </div>

        {weeks.map((week) => (
          <div key={dayKey(week[0])} role="row" className="grid grid-cols-7">
            {week.map((day) => {
              const isSelected = Boolean(selected && isSameDay(day, selected));
              const isDayDisabled = isUnavailable(day);

              return (
                <span key={dayKey(day)} role="gridcell" aria-selected={isSelected} className="p-px">
                  <button
                    type="button"
                    data-date={dayKey(day)}
                    tabIndex={isSameDay(day, focusedDate) ? 0 : -1}
                    disabled={isDayDisabled}
                    aria-current={isToday(day) ? "date" : undefined}
                    aria-label={format(day, "EEEE d MMMM yyyy")}
                    onClick={() => !isDayDisabled && onSelect(day)}
                    onFocus={() => setFocusedDate(day)}
                    className={cn(
                      "flex h-11 w-full items-center justify-center rounded-lg border border-transparent text-sm transition-colors focus-visible:outline-none focus-visible:border-foreground pointer-fine:h-9 pointer-fine:text-xs",
                      !isSameMonth(day, monthStart) && "text-muted-foreground/40",
                      isSameMonth(day, monthStart) && !isSelected && "text-foreground hover:bg-muted",
                      isToday(day) && !isSelected && "border-foreground/30 font-semibold",
                      isSelected && "bg-foreground text-background font-semibold hover:bg-foreground/90 focus-visible:border-neutral-500",
                      isDayDisabled && "cursor-not-allowed opacity-30 hover:bg-transparent"
                    )}
                  >
                    {format(day, "d")}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
