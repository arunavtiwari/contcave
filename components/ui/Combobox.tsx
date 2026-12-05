"use client";

import { Command, CommandEmpty, CommandInput, CommandItem, CommandList, defaultFilter } from "cmdk";
import { type ReactNode, useId, useState } from "react";
import { FiCheck, FiSearch, FiX } from "react-icons/fi";

import { CheckboxIndicator } from "@/components/ui/Checkbox";
import { FieldChevron, fieldTrigger, type FieldTriggerSize } from "@/components/ui/fieldTrigger";
import FormField, { fieldDescribedBy } from "@/components/ui/FormField";
import { menuOption } from "@/components/ui/menuSurface";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import Sheet, { SheetTitle } from "@/components/ui/Sheet";
import Spinner from "@/components/ui/Spinner";
import { MD_BREAKPOINT, useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";

export type ComboboxOption = { value: string; label: string };

type FieldProps = {
  id?: string;
  label?: string;
  "aria-label"?: string;
  description?: string;
  hint?: string;
  required?: boolean;
  error?: string;
  disabled?: boolean;
  placeholder?: string;
  size?: FieldTriggerSize;
  variant?: "vertical" | "horizontal";
  labelWidth?: string;
  className?: string;
};

type ListProps = {
  searchPlaceholder?: string;
  emptyText?: string;
  /** Controlled search text, for lists the caller loads per query. */
  search?: string;
  onSearchChange?: (search: string) => void;
  /** Off when the caller already filters (async results). */
  shouldFilter?: boolean;
  loading?: boolean;
};

/** Options are matched on their label (passed as keywords), never on their stored value. */
const matchLabel = (_value: string, search: string, keywords?: string[]) => defaultFilter(keywords?.join(" ") ?? "", search);

function OptionList({
  searchPlaceholder = "Search",
  emptyText = "No results",
  search,
  onSearchChange,
  shouldFilter = true,
  loading,
  children,
}: ListProps & { children: ReactNode }) {
  return (
    <Command label={searchPlaceholder} shouldFilter={shouldFilter} filter={matchLabel} className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3">
        <FiSearch size={15} aria-hidden="true" className="shrink-0 text-muted-foreground" />
        <CommandInput
          value={search}
          onValueChange={onSearchChange}
          placeholder={searchPlaceholder}
          className="h-10 w-full border-0 bg-transparent p-0 text-sm outline-none placeholder:text-muted-foreground focus:ring-0"
        />
        {loading && <Spinner />}
      </div>
      <CommandList className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1">
        {!loading && <CommandEmpty className="px-2 py-6 text-center text-sm text-muted-foreground">{emptyText}</CommandEmpty>}
        {children}
      </CommandList>
    </Command>
  );
}

type ShellProps = FieldProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What the closed field shows; null shows the placeholder. */
  display: ReactNode | null;
  onClear?: () => void;
  children: ReactNode;
};

/** The field, its trigger and the list surface: a dropdown from `md` up, a bottom sheet on phones where the keyboard leaves no room below the field. */
function PickerShell({
  id,
  label,
  "aria-label": ariaLabel,
  description,
  hint,
  required,
  error,
  disabled,
  placeholder = "Select",
  size = "sm",
  variant,
  labelWidth,
  className,
  open,
  onOpenChange,
  display,
  onClear,
  children,
}: ShellProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const isDesktop = useMediaQuery(MD_BREAKPOINT);
  const title = label ?? ariaLabel ?? placeholder;
  const showClear = Boolean(onClear) && display !== null && !disabled;

  return (
    <FormField
      id={fieldId}
      label={label}
      description={description}
      hint={hint}
      error={error}
      required={required}
      variant={variant}
      labelWidth={labelWidth}
      className={className}
    >
      <div className="relative">
        <Popover open={open && isDesktop} onOpenChange={onOpenChange} modal>
          <PopoverTrigger asChild>
            <button
              id={fieldId}
              type="button"
              role="combobox"
              aria-expanded={open}
              aria-label={ariaLabel}
              aria-invalid={error ? true : undefined}
              aria-describedby={fieldDescribedBy(fieldId, { description, error })}
              disabled={disabled}
              className={cn(fieldTrigger({ size, error: Boolean(error) }), showClear && (size === "xs" ? "pr-11" : "pr-13"))}
            >
              <span className={cn("min-w-0 flex-1 truncate", display === null && "text-muted-foreground")}>{display ?? placeholder}</span>
              <FieldChevron size={size} />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="flex max-h-[min(20rem,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) min-w-48 flex-col p-0"
          >
            {children}
          </PopoverContent>
        </Popover>
        {showClear && (
          <button
            type="button"
            onClick={onClear}
            aria-label={`Clear ${title.toLowerCase()}`}
            className={cn(
              "absolute top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground",
              size === "xs" ? "right-5" : "right-8"
            )}
          >
            <FiX size={14} aria-hidden="true" />
          </button>
        )}
      </div>

      <Sheet
        open={open && !isDesktop}
        onOpenChange={onOpenChange}
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="md:hidden"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-1">
          <SheetTitle className="text-base font-bold text-foreground">{title}</SheetTitle>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            className="-mr-2 flex size-11 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <FiX size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col pb-6">{children}</div>
      </Sheet>
    </FormField>
  );
}

type ComboboxProps<T extends ComboboxOption> = FieldProps &
  ListProps & {
    options: readonly T[];
    value: string | null | undefined;
    onChange: (value: string, option: T) => void;
    /** Shows a clear button while a value is picked. */
    onClear?: () => void;
    renderOption?: (option: T) => ReactNode;
    /** What to show for a value that is not among the current options (async results). */
    valueLabel?: string;
  };

/** A searchable single choice, shadcn's Combobox (cmdk in a Popover, a Sheet on phones). */
export default function Combobox<T extends ComboboxOption>({
  options,
  value,
  onChange,
  onClear,
  renderOption,
  valueLabel,
  searchPlaceholder,
  emptyText,
  search,
  onSearchChange,
  shouldFilter,
  loading,
  ...field
}: ComboboxProps<T>) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  const display = selected?.label ?? (valueLabel || null);

  return (
    <PickerShell {...field} open={open} onOpenChange={setOpen} display={display} onClear={onClear}>
      <OptionList
        searchPlaceholder={searchPlaceholder}
        emptyText={emptyText}
        search={search}
        onSearchChange={onSearchChange}
        shouldFilter={shouldFilter}
        loading={loading}
      >
        {options.map((option) => (
          <CommandItem
            key={option.value}
            value={option.value}
            keywords={[option.label]}
            onSelect={() => {
              onChange(option.value, option);
              setOpen(false);
            }}
            className={menuOption}
          >
            <span className="min-w-0 flex-1 truncate">{renderOption?.(option) ?? option.label}</span>
            {option.value === value && <FiCheck size={15} aria-hidden="true" className="shrink-0" />}
          </CommandItem>
        ))}
      </OptionList>
    </PickerShell>
  );
}

export type MultiComboboxOption = ComboboxOption & { indeterminate?: boolean };

type MultiComboboxProps = FieldProps &
  Pick<ListProps, "searchPlaceholder" | "emptyText"> & {
    options: readonly MultiComboboxOption[];
    selected: readonly string[];
    /** One line for the closed field, e.g. "All sets" or "2 sets". */
    summary: string;
    onToggle: (value: string) => void;
  };

/** A searchable list of checkboxes that stays open while ticking, summarised on one line when closed. */
export function MultiCombobox({ options, selected, summary, onToggle, searchPlaceholder, emptyText, ...field }: MultiComboboxProps) {
  const [open, setOpen] = useState(false);

  return (
    <PickerShell {...field} open={open} onOpenChange={setOpen} display={summary}>
      <OptionList searchPlaceholder={searchPlaceholder} emptyText={emptyText}>
        {options.map((option) => (
          <CommandItem
            key={option.value}
            value={option.value}
            keywords={[option.label]}
            onSelect={() => onToggle(option.value)}
            className={cn(menuOption, "justify-start gap-2.5")}
          >
            <CheckboxIndicator checked={selected.includes(option.value)} indeterminate={option.indeterminate} />
            <span className="min-w-0 flex-1 truncate">{option.label}</span>
          </CommandItem>
        ))}
      </OptionList>
    </PickerShell>
  );
}
