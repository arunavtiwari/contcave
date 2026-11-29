"use client";

import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import React from "react";
import { IconType } from "react-icons";

import Spinner from "@/components/ui/Spinner";
import { textLinkVariants } from "@/components/ui/TextLink";
import Tooltip from "@/components/ui/Tooltip";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "relative flex cursor-pointer items-center justify-center gap-2 border font-medium transition button-active focus-visible:outline-none focus-visible:border-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-foreground border-foreground text-background focus-visible:border-neutral-500",
        success: "bg-success border-success text-background",
        destructive: "bg-destructive border-destructive text-destructive-foreground",
        ghost: "bg-transparent border-transparent text-foreground hover:bg-muted",
        secondary: "bg-background/10 border-background/20 text-background",
        outline: "bg-background border-border text-foreground hover:bg-muted",
        glass: "glass text-foreground border-border/40 hover:bg-background/80",
        link: "w-fit! border-transparent bg-transparent",
      },
      size: {
        sm: "h-10 px-4 text-sm",
        md: "h-11 px-6 text-sm",
        lg: "h-12 px-6 text-base",
      },
      outline: {
        true: "",
      },
      rounded: {
        true: "rounded-full",
        false: "rounded-xl",
      },
      fit: {
        true: "w-fit",
        false: "w-full",
      },
      isIconOnly: {
        true: "",
      },
      tone: {
        default: "",
        muted: "",
      },
    },
    compoundVariants: [
      { variant: "default", outline: true, className: "border-border bg-background text-foreground hover:bg-muted" },
      { variant: "success", outline: true, className: "bg-background border-success text-success-text hover:bg-success/2" },
      { variant: "destructive", outline: true, className: "bg-background border-destructive text-danger-text hover:bg-destructive/2" },
      { variant: "ghost", outline: true, className: "bg-transparent border-border text-foreground" },
      { variant: "secondary", outline: true, className: "border-background/20 text-background" },
      { isIconOnly: true, outline: true, className: "border-border bg-background text-foreground hover:bg-muted" },
      { isIconOnly: true, size: "sm", className: "size-11 p-0 sm:size-9" },
      { isIconOnly: true, size: "md", className: "size-11 p-0" },
      { isIconOnly: true, size: "lg", className: "size-12 p-0" },
      { isIconOnly: true, className: "rounded-xl" },
      { variant: "link", className: "h-auto px-0" },
      { variant: "link", tone: "default", className: textLinkVariants() },
      { variant: "link", tone: "muted", className: textLinkVariants({ variant: "muted" }) },
    ],
    defaultVariants: {
      variant: "default",
      size: "sm",
      rounded: false,
      fit: false,
      tone: "default",
    },
  }
);

const INVERSE_VARIANTS = new Set(["default", "success", "destructive", "secondary"]);

interface Props extends React.ButtonHTMLAttributes<HTMLButtonElement | HTMLAnchorElement>, VariantProps<typeof buttonVariants> {
  label?: string;
  loading?: boolean;
  icon?: IconType;
  isColor?: boolean;
  href?: string;
  target?: "_blank" | "_self";
  className?: string;
  tooltip?: string;
}

const Button = React.forwardRef<HTMLButtonElement | HTMLAnchorElement, Props>(
  (
    {
      label,
      loading,
      outline,
      rounded,
      icon: Icon,
      isColor,
      href,
      target,
      type = "button",
      variant,
      size,
      fit,
      isIconOnly,
      tone,
      className,
      children,
      disabled,
      tooltip,
      title,
      onClick,
      ...props
    },
    ref
  ) => {
    const computedIsIconOnly = isIconOnly !== undefined ? isIconOnly : (!label && !!Icon && !children);

    const computedFit = computedIsIconOnly ? true : fit;

    const finalClasses = cn(
      buttonVariants({ variant, size, outline, rounded, fit: computedFit, isIconOnly: computedIsIconOnly, tone }),
      className
    );

    const iconSize = {
      sm: 16,
      md: 20,
      lg: 24,
    }[size || "sm"];

    const content = (
      <>
        {loading && (
          <Spinner size="md" tone={!outline && INVERSE_VARIANTS.has(variant ?? "default") ? "inverse" : "default"} />
        )}
        {Icon && !loading && (
          <Icon size={iconSize} className={cn(isColor && "text-info")} />
        )}
        {label && <span className="leading-none">{loading ? "Processing..." : label}</span>}
        {children && !loading && children}
        {!label && !children && loading && <span className="sr-only">Processing...</span>}
      </>
    );

    const commonProps = {
      ...props,
      title: tooltip ? undefined : title,
    };

    const isExternalOrApi = Boolean(
      href && (
        href.startsWith("/api/") ||
        href.startsWith("http://") ||
        href.startsWith("https://") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:")
      )
    );

    const button = href ? (
      isExternalOrApi ? (
        <a
          href={href}
          target={target}
          rel={target === "_blank" ? "noopener noreferrer" : undefined}
          className={finalClasses}
          ref={ref as React.Ref<HTMLAnchorElement>}
          onClick={onClick}
          {...commonProps}
        >
          {content}
        </a>
      ) : (
        <Link
          href={href}
          target={target}
          rel={target === "_blank" ? "noopener noreferrer" : undefined}
          className={finalClasses}
          ref={ref as React.Ref<HTMLAnchorElement>}
          onClick={onClick}
          {...commonProps}
        >
          {content}
        </Link>
      )
    ) : (
      <button
        type={type as "button" | "submit" | "reset"}
        disabled={disabled || loading}
        onClick={onClick}
        className={finalClasses}
        ref={ref as React.Ref<HTMLButtonElement>}
        {...commonProps}
      >
        {content}
      </button>
    );

    if (tooltip) {
      return (
        <Tooltip content={tooltip}>
          <span className={cn("inline-flex", computedFit ? "w-fit" : "w-full")}>
            {button}
          </span>
        </Tooltip>
      );
    }

    return button;
  }
);

Button.displayName = "Button";

export default Button;

