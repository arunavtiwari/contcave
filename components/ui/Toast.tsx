"use client";

import type { CSSProperties } from "react";
import { toast, Toaster as SonnerToaster } from "sonner";

export { toast };

const tone = (color: string, text: string) => ({
  bg: `color-mix(in srgb, var(${color}) 8%, var(--color-background))`,
  border: `color-mix(in srgb, var(${color}) 25%, var(--color-background))`,
  text: `var(${text})`,
});

const tones = {
  success: tone("--color-success", "--color-success-text"),
  warning: tone("--color-warning", "--color-warning-text"),
  error: tone("--color-danger", "--color-danger-text"),
  info: tone("--color-info", "--color-info"),
};

const toasterStyle = {
  "--border-radius": "1rem",
  "--normal-bg": "var(--color-background)",
  "--normal-border": "var(--color-border)",
  "--normal-text": "var(--color-foreground)",
  ...Object.fromEntries(
    Object.entries(tones).flatMap(([type, { bg, border, text }]) => [
      [`--${type}-bg`, bg],
      [`--${type}-border`, border],
      [`--${type}-text`, text],
    ])
  ),
} as CSSProperties;

export function Toaster() {
  return (
    <SonnerToaster
      position="top-center"
      richColors
      style={toasterStyle}
    />
  );
}
