"use client";

import * as Radix from "@radix-ui/react-select";
import { useId } from "react";
import { FiCheck, FiChevronDown, FiChevronUp } from "react-icons/fi";

import { FieldChevron, fieldTrigger, type FieldTriggerSize } from "@/components/ui/fieldTrigger";
import FormField, { fieldDescribedBy } from "@/components/ui/FormField";
import { MENU_OFFSET, menuOption, menuSurface } from "@/components/ui/menuSurface";
import { cn } from "@/lib/utils";

export type SelectOption = { value: string; label: string };

type Props = {
  id?: string;
  label?: string;
  "aria-label"?: string;
  description?: string;
  hint?: string;
  required?: boolean;
  error?: string;
  disabled?: boolean;
  placeholder?: string;
  options: readonly SelectOption[];
  value: string | null | undefined;
  onChange: (value: string) => void;
  size?: FieldTriggerSize;
  variant?: "vertical" | "horizontal";
  labelWidth?: string;
  className?: string;
};

const SCROLL_BUTTON = "flex h-6 cursor-default items-center justify-center text-muted-foreground";

/** A plain single choice (no search), shadcn's Select on Radix. Use `Combobox` when the list needs search or clearing. */
export default function Select({
  id,
  label,
  "aria-label": ariaLabel,
  description,
  hint,
  required,
  error,
  disabled,
  placeholder = "Select",
  options,
  value,
  onChange,
  size = "sm",
  variant,
  labelWidth,
  className,
}: Props) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;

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
      <Radix.Root value={value ?? ""} onValueChange={onChange} disabled={disabled} required={required}>
        <Radix.Trigger
          id={fieldId}
          aria-label={ariaLabel}
          aria-invalid={error ? true : undefined}
          aria-describedby={fieldDescribedBy(fieldId, { description, error })}
          className={cn(fieldTrigger({ size, error: Boolean(error) }), "data-placeholder:text-muted-foreground")}
        >
          <span className="truncate">
            <Radix.Value placeholder={placeholder} />
          </span>
          <Radix.Icon asChild>
            <FieldChevron size={size} />
          </Radix.Icon>
        </Radix.Trigger>
        <Radix.Portal>
          <Radix.Content
            position="popper"
            sideOffset={MENU_OFFSET}
            className={cn(
              menuSurface,
              "max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width)"
            )}
          >
            <Radix.ScrollUpButton className={SCROLL_BUTTON}>
              <FiChevronUp size={14} aria-hidden="true" />
            </Radix.ScrollUpButton>
            <Radix.Viewport className="max-h-70 p-1">
              {options.map((option) => (
                <Radix.Item key={option.value} value={option.value} className={menuOption}>
                  <Radix.ItemText>{option.label}</Radix.ItemText>
                  <Radix.ItemIndicator>
                    <FiCheck size={15} aria-hidden="true" />
                  </Radix.ItemIndicator>
                </Radix.Item>
              ))}
            </Radix.Viewport>
            <Radix.ScrollDownButton className={SCROLL_BUTTON}>
              <FiChevronDown size={14} aria-hidden="true" />
            </Radix.ScrollDownButton>
          </Radix.Content>
        </Radix.Portal>
      </Radix.Root>
    </FormField>
  );
}
