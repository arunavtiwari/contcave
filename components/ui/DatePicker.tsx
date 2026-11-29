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
  isValid,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfToday,
  startOfWeek,
  subMonths,
} from "date-fns";
import * as React from "react";
import { FiCalendar, FiChevronLeft, FiChevronRight } from "react-icons/fi";

import Button from "@/components/ui/Button";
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

function parseDateValue(val: string | Date | null | undefined): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isValid(val) ? val : null;
  const parsed = parseISO(val);
  return isValid(parsed) ? parsed : null;
}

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
  const gridRef = React.useRef<HTMLDivElement>(null);
  const focusPending = React.useRef(false);
  const monthLabelId = React.useId();

  const min = minDate && startOfDay(minDate);
  const max = maxDate && startOfDay(maxDate);
  const isOutOfRange = (day: Date) => Boolean((min && isBefore(day, min)) || (max && isAfter(day, max)));
  const clampDay = (day: Date) => (min && isBefore(day, min) ? min : max && isAfter(day, max) ? max : day);

  const selectedDate = React.useMemo(() => parseDateValue(value), [value]);
  const [focusedDate, setFocusedDate] = React.useState<Date>(() => clampDay(startOfDay(selectedDate ?? new Date())));

  const [prevSelectedDate, setPrevSelectedDate] = React.useState(selectedDate);
  if (selectedDate !== prevSelectedDate) {
    setPrevSelectedDate(selectedDate);
    if (selectedDate) setFocusedDate(startOfDay(selectedDate));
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
  const today = startOfToday();

  const select = (day: Date) => {
    if (disabled || isOutOfRange(day)) return;
    onChange?.(dayKey(day), day);
    setIsOpen(false);
  };

  const moveFocus = (day: Date) => {
    focusPending.current = true;
    setFocusedDate(clampDay(day));
  };

  const onGridKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const move = KEY_MOVES[event.key];
    if (!move) return;
    event.preventDefault();
    moveFocus(move(focusedDate));
  };

  const onOpenChange = (open: boolean) => {
    if (open) setFocusedDate(clampDay(startOfDay(selectedDate ?? new Date())));
    setIsOpen(open);
  };

  const heightClass = {
    sm: "h-10 text-sm",
    md: "h-11 text-sm",
    lg: "h-12 text-base",
  }[size];

  return (
    <FormField
      id={id}
      label={label}
      description={description}
      error={error}
      required={required}
    >
      <Popover open={isOpen} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            disabled={disabled}
            aria-describedby={fieldDescribedBy(id, { description, error })}
            className={cn(
              "flex w-full items-center justify-between gap-2.5 rounded-xl border border-border bg-background px-3.5 text-left transition-colors duration-150 select-none focus-visible:outline-none focus-visible:border-foreground",
              heightClass,
              error && "border-destructive text-danger-text",
              disabled && "cursor-not-allowed opacity-50",
              !disabled && "hover:border-foreground/40",
              isOpen && "border-foreground",
              className
            )}
          >
            <span className="flex items-center gap-2.5 min-w-0 truncate">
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
            gridRef.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
          }}
          className="w-[min(22rem,calc(100vw-2rem))] rounded-xl p-2 select-none pointer-fine:w-72 pointer-fine:p-3.5"
        >
          <div className="flex items-center justify-between pb-3 border-b border-border">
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
                  const isSelected = Boolean(selectedDate && isSameDay(day, selectedDate));
                  const isDayDisabled = isOutOfRange(day);

                  return (
                    <span key={dayKey(day)} role="gridcell" aria-selected={isSelected} className="p-px">
                      <button
                        type="button"
                        data-date={dayKey(day)}
                        tabIndex={isSameDay(day, focusedDate) ? 0 : -1}
                        disabled={isDayDisabled}
                        aria-current={isToday(day) ? "date" : undefined}
                        aria-label={format(day, "EEEE d MMMM yyyy")}
                        onClick={() => select(day)}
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

          <div className="mt-3 pt-2.5 border-t border-border flex items-center justify-between">
            <Button variant="link" tone="muted" label="Today" disabled={isOutOfRange(today)} onClick={() => select(today)} className="text-xs text-foreground" />
            <Button variant="link" tone="muted" label="Close" onClick={() => setIsOpen(false)} className="text-xs" />
          </div>
        </PopoverContent>
      </Popover>
    </FormField>
  );
}
