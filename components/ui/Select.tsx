"use client";

import * as React from "react";
import { FiCheck, FiChevronDown, FiX } from "react-icons/fi";
import ReactSelect, {
  type ClearIndicatorProps,
  components,
  type DropdownIndicatorProps,
  type GroupBase,
  type MenuProps,
  type MultiValueRemoveProps,
  type OptionProps,
  type Props as ReactSelectProps,
  type StylesConfig,
} from "react-select";
import AsyncSelect from "react-select/async";

import { CheckboxIndicator } from "@/components/ui/Checkbox";
import FormField from "@/components/ui/FormField";
import { cn } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
  [key: string]: unknown;
}

interface CustomSelectProps<
  Option = SelectOption,
  IsMulti extends boolean = false,
  Group extends GroupBase<Option> = GroupBase<Option>
> extends ReactSelectProps<Option, IsMulti, Group> {
  variant?: "vertical" | "horizontal";
  size?: "xs" | "sm" | "md" | "lg";
  error?: string;
  className?: string;
  isAsync?: boolean;
  loadOptions?: (
    inputValue: string,
    callback: (options: Option[]) => void
  ) => Promise<Option[]> | void;
  cacheOptions?: boolean;
  defaultOptions?: boolean | Option[];
}

const CustomDropdownIndicator = <
  Option,
  IsMulti extends boolean,
  Group extends GroupBase<Option>
>(
  props: DropdownIndicatorProps<Option, IsMulti, Group>
) => {
  const isXs = (props.selectProps as CustomSelectProps<Option, IsMulti, Group>).size === "xs";
  return (
    <components.DropdownIndicator {...props}>
      <FiChevronDown
        size={isXs ? 12 : 15}
        className={cn(
          "text-muted-foreground transition-transform duration-200",
          props.selectProps.menuIsOpen && "rotate-180 text-foreground"
        )}
      />
    </components.DropdownIndicator>
  );
};

const CustomClearIndicator = <
  Option,
  IsMulti extends boolean,
  Group extends GroupBase<Option>
>(
  props: ClearIndicatorProps<Option, IsMulti, Group>
) => {
  const isXs = (props.selectProps as CustomSelectProps<Option, IsMulti, Group>).size === "xs";
  return (
    <components.ClearIndicator {...props}>
      <FiX
        size={isXs ? 12 : 14}
        className="text-muted-foreground hover:text-foreground transition-colors"
      />
    </components.ClearIndicator>
  );
};

const CustomMultiValueRemove = <
  Option,
  IsMulti extends boolean,
  Group extends GroupBase<Option>
>(
  props: MultiValueRemoveProps<Option, IsMulti, Group>
) => {
  return (
    <components.MultiValueRemove {...props}>
      <FiX size={12} className="text-muted-foreground hover:text-foreground" />
    </components.MultiValueRemove>
  );
};

const stopScrollLock = (event: React.SyntheticEvent) => event.stopPropagation();

/** The menu is portalled to <body>; a dialog's scroll lock would otherwise swallow its wheel and touch scrolling. */
const CustomMenu = <
  Option,
  IsMulti extends boolean,
  Group extends GroupBase<Option>
>(
  props: MenuProps<Option, IsMulti, Group>
) => (
  <components.Menu {...props} innerProps={{ ...props.innerProps, onWheel: stopScrollLock, onTouchMove: stopScrollLock }} />
);

const CustomOption = <
  Option,
  IsMulti extends boolean,
  Group extends GroupBase<Option>
>(
  props: OptionProps<Option, IsMulti, Group>
) => {
  const isXs = (props.selectProps as CustomSelectProps<Option, IsMulti, Group>).size === "xs";
  if (props.selectProps.controlShouldRenderValue === false && props.isMulti) {
    const indeterminate = Boolean((props.data as { indeterminate?: boolean }).indeterminate);
    return (
      <components.Option {...props}>
        <div className={cn("flex w-full items-center gap-2.5", isXs ? "text-xs" : "text-sm")}>
          <CheckboxIndicator checked={props.isSelected} indeterminate={indeterminate} />
          <span className="truncate">{props.label}</span>
        </div>
      </components.Option>
    );
  }
  return (
    <components.Option {...props}>
      <div className={cn("flex items-center justify-between w-full gap-2", isXs ? "text-xs" : "text-sm")}>
        <span className="truncate">{props.label}</span>
        {props.isSelected && (
          <FiCheck
            size={isXs ? 12 : 14}
            className="text-foreground shrink-0"
          />
        )}
      </div>
    </components.Option>
  );
};

const getSelectDimensions = (size: "xs" | "sm" | "md" | "lg") => {
  switch (size) {
    case "xs":
      return { height: "32px", radius: "0.5rem", fontSize: "0.75rem", padding: "0 8px" };
    case "md":
      return { height: "44px", radius: "0.75rem", fontSize: "0.875rem", padding: "0 14px" };
    case "lg":
      return { height: "48px", radius: "0.75rem", fontSize: "1rem", padding: "0 16px" };
    case "sm":
    default:
      return { height: "40px", radius: "0.75rem", fontSize: "0.875rem", padding: "0 14px" };
  }
};

function getSelectStyles<
  Option = SelectOption,
  IsMulti extends boolean = false,
  Group extends GroupBase<Option> = GroupBase<Option>
>(
  size: "xs" | "sm" | "md" | "lg" = "sm",
  error?: string
): StylesConfig<Option, IsMulti, Group> {
  const dims = getSelectDimensions(size);

  return {
    control: (provided, state) => ({
      ...provided,
      backgroundColor: "var(--color-background)",
      borderWidth: "1px",
      borderColor: error
        ? "var(--color-destructive)"
        : state.isFocused
        ? "var(--color-foreground)"
        : "var(--color-border)",
      borderRadius: dims.radius,
      padding: "0",
      boxShadow: "none",
      minHeight: dims.height,
      height: state.selectProps.isMulti ? "auto" : dims.height,
      fontSize: dims.fontSize,
      cursor: "pointer",
      transition: "border-color 0.15s ease",
      "&:hover": {
        borderColor: error
          ? "var(--color-destructive)"
          : state.isFocused
          ? "var(--color-foreground)"
          : "rgba(0, 0, 0, 0.35)",
      },
    }),
    input: (provided) => ({
      ...provided,
      fontSize: dims.fontSize,
      margin: 0,
      padding: 0,
      color: "var(--color-foreground)",
      fontWeight: 400,
    }),
    valueContainer: (provided, state) => ({
      ...provided,
      padding: state.isMulti && state.hasValue && state.selectProps.controlShouldRenderValue !== false ? "4px 6px" : dims.padding,
      gap: size === "xs" ? "2px" : "4px",
    }),
    singleValue: (provided) => ({
      ...provided,
      margin: 0,
      fontSize: dims.fontSize,
      fontWeight: 400,
      color: "var(--color-foreground)",
    }),
    placeholder: (provided) => ({
      ...provided,
      margin: 0,
      fontSize: dims.fontSize,
      fontWeight: 400,
      color: "var(--color-muted-foreground)",
    }),
    option: (provided, state) => ({
      ...provided,
      cursor: "pointer",
      fontSize: dims.fontSize,
      padding: size === "xs" ? "4px 8px" : "7px 10px",
      borderRadius: "0.375rem",
      backgroundColor: state.isSelected && state.selectProps.controlShouldRenderValue !== false
        ? "var(--color-muted)"
        : state.isFocused
        ? "var(--color-muted)"
        : "transparent",
      color: "var(--color-foreground)",
      transition: "background-color 0.12s ease",
      ":active": {
        backgroundColor: "var(--color-muted)",
      },
    }),
  menu: (provided) => ({
    ...provided,
    borderRadius: size === "xs" ? "0.5rem" : "0.75rem",
    overflow: "hidden",
    marginTop: "4px",
    boxShadow: "none",
    border: "1px solid var(--color-border)",
    backgroundColor: "var(--color-background)",
    padding: "3px",
    zIndex: 9999,
  }),
  menuList: (provided) => ({
    ...provided,
    padding: "1px",
    display: "flex",
    flexDirection: "column",
    gap: "1px",
  }),
  menuPortal: (base) => ({ ...base, zIndex: 100002, pointerEvents: "auto" }),
  indicatorSeparator: () => ({ display: "none" }),
  dropdownIndicator: (provided) => ({
    ...provided,
    padding: size === "xs" ? "0 4px" : "0 8px",
    cursor: "pointer",
  }),
  clearIndicator: (provided) => ({
    ...provided,
    padding: "0 4px",
    cursor: "pointer",
  }),
  indicatorsContainer: (provided) => ({
    ...provided,
    paddingRight: "6px",
  }),
  multiValue: (provided) => ({
    ...provided,
    backgroundColor: "var(--color-muted)",
    borderRadius: "0.375rem",
    border: "1px solid var(--color-border)",
    padding: "1px 4px",
    margin: 0,
  }),
  multiValueLabel: (provided) => ({
    ...provided,
    color: "var(--color-foreground)",
    fontSize: "0.75rem",
    fontWeight: 500,
  }),
  multiValueRemove: (provided) => ({
    ...provided,
    borderRadius: "0.25rem",
    cursor: "pointer",
    ":hover": { backgroundColor: "transparent", color: "var(--color-foreground)" },
  }),
  };
};

function Select<
  Option = SelectOption,
  IsMulti extends boolean = false,
  Group extends GroupBase<Option> = GroupBase<Option>
>({
  variant = "vertical",
  labelWidth,
  size = "sm",
  label,
  description,
  hint,
  required,
  error,
  className,
  isSearchable = false,
  isAsync = false,
  loadOptions,
  cacheOptions,
  defaultOptions,
  maxMenuHeight = 280,
  components: userComponents,
  valueSummary,
  ...props
}: CustomSelectProps<Option, IsMulti, Group> & {
  label?: string;
  description?: string;
  hint?: string;
  required?: boolean;
  labelWidth?: string;
  /** Multi-select shown as one line ("All sets", "2 sets") with a ticked, stay-open option list instead of chips. */
  valueSummary?: string;
}) {
  const generatedId = React.useId();
  const reactSelectId = props.inputId ?? generatedId;
  const baseStyles = getSelectStyles<Option, IsMulti, Group>(size, error);
  const customStyles: StylesConfig<Option, IsMulti, Group> = valueSummary
    ? { ...baseStyles, placeholder: (provided, state) => ({ ...baseStyles.placeholder?.(provided, state), color: "var(--color-foreground)" }) }
    : baseStyles;
  const summaryProps = valueSummary
    ? { placeholder: valueSummary, controlShouldRenderValue: false, hideSelectedOptions: false, closeMenuOnSelect: false }
    : {};
  const [isMounted, setIsMounted] = React.useState(false);

  React.useEffect(() => {
    setIsMounted(true);
  }, []);

  const mergedComponents = React.useMemo(
    () => ({
      DropdownIndicator: CustomDropdownIndicator,
      ClearIndicator: CustomClearIndicator,
      MultiValueRemove: CustomMultiValueRemove,
      Menu: CustomMenu,
      Option: CustomOption,
      IndicatorSeparator: () => null,
      ...userComponents,
    }),
    [userComponents]
  );

  if (!isMounted) {
    const dims = getSelectDimensions(size);
    const rawVal = (props.value ?? props.defaultValue) as SelectOption | SelectOption[] | null | undefined;
    let display = "";
    if (Array.isArray(rawVal)) {
      display = rawVal
        .map((v) => (v && typeof v === "object" && "label" in v ? String(v.label) : ""))
        .filter(Boolean)
        .join(", ");
    } else if (rawVal && typeof rawVal === "object" && "label" in rawVal) {
      display = String(rawVal.label);
    }
    const hasValue = Boolean(display);
    const placeholderText = display || (props.placeholder ? String(props.placeholder) : "Select...");

    return (
      <FormField
        id={reactSelectId}
        label={label}
        description={description}
        hint={hint}
        error={error}
        required={required}
        variant={variant}
        labelWidth={labelWidth}
      >
        <div className={cn("w-full", className)}>
          <div
            style={{
              height: dims.height,
              borderRadius: dims.radius,
              fontSize: dims.fontSize,
              padding: dims.padding,
            }}
            className={cn(
              "flex w-full items-center justify-between border bg-background text-foreground select-none transition-colors",
              error ? "border-destructive" : "border-border"
            )}
          >
            <span className={cn("truncate", !hasValue && "text-muted-foreground")}>
              {placeholderText}
            </span>
            <FiChevronDown
              size={size === "xs" ? 12 : 15}
              className="text-muted-foreground shrink-0 ml-1"
            />
          </div>
        </div>
      </FormField>
    );
  }

  return (
    <FormField
      id={reactSelectId}
      label={label}
      description={description}
      hint={hint}
      error={error}
      required={required}
      variant={variant}
      labelWidth={labelWidth}
    >
      <div className={cn("w-full", className)}>
        {isAsync ? (
          <AsyncSelect
            instanceId={reactSelectId}
            inputId={reactSelectId}
            styles={customStyles}
            components={mergedComponents}
            isSearchable={isSearchable}
            menuPortalTarget={typeof document !== "undefined" ? document.body : null}
            menuPosition="fixed"
            menuPlacement="auto"
            maxMenuHeight={maxMenuHeight}
            loadOptions={loadOptions}
            cacheOptions={cacheOptions}
            defaultOptions={defaultOptions}
            {...props}
            {...summaryProps}
          />
        ) : (
          <ReactSelect
            instanceId={reactSelectId}
            inputId={reactSelectId}
            styles={customStyles}
            components={mergedComponents}
            isSearchable={isSearchable}
            menuPortalTarget={typeof document !== "undefined" ? document.body : null}
            menuPosition="fixed"
            menuPlacement="auto"
            maxMenuHeight={maxMenuHeight}
            {...props}
            {...summaryProps}
          />
        )}
      </div>
    </FormField>
  );
}

export default Select;
