import type { ReactNode } from "react";

import Button from "@/components/ui/Button";
import { RequiredMark } from "@/components/ui/FormField";
import Heading from "@/components/ui/Heading";
import { MOBILE_BAR_BUTTON } from "@/components/ui/MobileActionBar";
import { cn } from "@/lib/utils";

const ACTION_BUTTON = cn("md:w-fit", MOBILE_BAR_BUTTON);

/** Label column width for horizontal fields inside a FormSection. */
export const FORM_LABEL_WIDTH = "sm:w-72";

type FormSectionProps = {
  title: string;
  subtitle?: string;
  variant?: "card" | "divided";
  required?: boolean;
  children: ReactNode;
};

/** A titled group of fields: a bordered card, or a divided block within a long form. */
export function FormSection({ title, subtitle, variant = "card", required, children }: FormSectionProps) {
  const isCard = variant === "card";
  return (
    <section className={cn("flex flex-col", isCard ? "gap-4" : "gap-5 border-t border-border pt-8 sm:gap-6")}>
      <Heading
        title={required ? <>{title}<RequiredMark /></> : title}
        subtitle={subtitle}
        variant={isCard ? "h6" : "h5"}
        as={isCard ? "h3" : "h2"}
        subtitleClassName="text-sm"
      />
      <fieldset className={cn(isCard ? "space-y-4 rounded-xl border border-border p-6" : "flex min-w-0 flex-col gap-5 sm:gap-6")}>
        <legend className="sr-only">{title}</legend>
        {children}
      </fieldset>
    </section>
  );
}

type FormActionsProps = {
  isDirty: boolean;
  isSaving: boolean;
  onDiscard: () => void;
  saveLabel?: string;
};

/** Settings-page actions: Save stays disabled until something changes; Discard appears only then. */
export function FormActions({ isDirty, isSaving, onDiscard, saveLabel = "Save" }: FormActionsProps) {
  return (
    <div className="flex flex-col-reverse gap-2 md:flex-row md:justify-end">
      {isDirty && <Button label="Discard" variant="outline" type="button" disabled={isSaving} onClick={onDiscard} className={ACTION_BUTTON} />}
      <Button label={saveLabel} type="submit" loading={isSaving} disabled={!isDirty || isSaving} className={ACTION_BUTTON} />
    </div>
  );
}
