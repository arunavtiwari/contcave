"use client";

import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  isValid,
  parseISO,
  startOfMonth,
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

const WEEKDAY_NAMES = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function parseDateValue(val: string | Date | null | undefined): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isValid(val) ? val : null;
  try {
    const parsed = parseISO(val);
    return isValid(parsed) ? parsed : null;
  } catch {
    return null;
  }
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

  const selectedDate = React.useMemo(() => parseDateValue(value), [value]);
  const [currentMonth, setCurrentMonth] = React.useState<Date>(
    () => selectedDate || new Date()
  );

  const [prevSelectedDate, setPrevSelectedDate] = React.useState(selectedDate);
  if (selectedDate !== prevSelectedDate) {
    setPrevSelectedDate(selectedDate);
    if (selectedDate) {
      setCurrentMonth(selectedDate);
    }
  }

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(monthStart);
  const calendarStart = startOfWeek(monthStart);
  const calendarEnd = endOfWeek(monthEnd);

  const calendarDays = React.useMemo(
    () => eachDayOfInterval({ start: calendarStart, end: calendarEnd }),
    [calendarStart, calendarEnd]
  );

  const handleSelectDay = (day: Date) => {
    if (disabled) return;
    const formatted = format(day, "yyyy-MM-dd");
    onChange?.(formatted, day);
    setIsOpen(false);
  };

  const handleTodayClick = () => {
    const today = new Date();
    const formatted = format(today, "yyyy-MM-dd");
    setCurrentMonth(today);
    onChange?.(formatted, today);
    setIsOpen(false);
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
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            disabled={disabled}
            aria-describedby={fieldDescribedBy(id, { description, error })}
            className={cn(
              "flex w-full items-center justify-between gap-2.5 rounded-xl border border-border bg-background px-3.5 text-left transition-colors duration-150 select-none focus-visible:outline-none focus-visible:border-foreground",
              heightClass,
              error && "border-destructive text-destructive",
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
          surface="solid"
          align="start"
          sideOffset={6}
          aria-label={label ?? "Choose a date"}
          className="w-72 rounded-xl p-3.5 select-none"
        >
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <span className="text-sm font-semibold text-foreground" aria-live="polite">
              {format(currentMonth, "MMMM yyyy")}
            </span>
            <div className="flex items-center gap-1">
              <Button
                isIconOnly
                outline
                icon={FiChevronLeft}
                aria-label="Previous month"
                onClick={() => setCurrentMonth((m) => subMonths(m, 1))}
                className="text-muted-foreground hover:text-foreground"
              />
              <Button
                isIconOnly
                outline
                icon={FiChevronRight}
                aria-label="Next month"
                onClick={() => setCurrentMonth((m) => addMonths(m, 1))}
                className="text-muted-foreground hover:text-foreground"
              />
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 pt-2 pb-1 text-center" aria-hidden="true">
            {WEEKDAY_NAMES.map((name) => (
              <div key={name} className="text-[11px] font-medium text-muted-foreground">
                {name}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((day) => {
              const isCurrentMonth = isSameMonth(day, currentMonth);
              const isSelected = Boolean(selectedDate && isSameDay(day, selectedDate));
              const isCurrentDay = isToday(day);
              const isBeforeMin = minDate && day < minDate;
              const isAfterMax = maxDate && day > maxDate;
              const isDayDisabled = Boolean(isBeforeMin || isAfterMax);

              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  disabled={isDayDisabled}
                  aria-pressed={isSelected}
                  aria-label={format(day, "EEEE d MMMM yyyy")}
                  onClick={() => handleSelectDay(day)}
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-xs transition-colors focus-visible:outline-none focus-visible:border-foreground",
                    !isCurrentMonth && "text-muted-foreground/40",
                    isCurrentMonth && !isSelected && "text-foreground hover:bg-muted",
                    isCurrentDay && !isSelected && "border-foreground/30 font-semibold",
                    isSelected && "bg-foreground text-background font-semibold hover:bg-foreground/90 focus-visible:border-neutral-500",
                    isDayDisabled && "cursor-not-allowed opacity-30 hover:bg-transparent"
                  )}
                >
                  {format(day, "d")}
                </button>
              );
            })}
          </div>

          <div className="mt-3 pt-2.5 border-t border-border flex items-center justify-between">
            <Button variant="link" tone="muted" label="Today" onClick={handleTodayClick} className="text-xs text-foreground" />
            <Button variant="link" tone="muted" label="Close" onClick={() => setIsOpen(false)} className="text-xs" />
          </div>
        </PopoverContent>
      </Popover>
    </FormField>
  );
}
