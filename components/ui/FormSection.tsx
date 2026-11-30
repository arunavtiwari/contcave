import type { ReactNode } from "react";

import Button from "@/components/ui/Button";
import Heading from "@/components/ui/Heading";

/** Label column width for horizontal fields inside a FormSection. */
export const FORM_LABEL_WIDTH = "sm:w-72";

/** A titled, bordered group of fields. */
export function FormSection({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <Heading title={title} subtitle={subtitle} variant="h6" as="h3" subtitleClassName="text-sm" />
      <fieldset className="space-y-4 rounded-xl border border-border p-6">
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
    <div className="flex justify-end gap-2">
      {isDirty && <Button label="Discard" variant="outline" type="button" disabled={isSaving} onClick={onDiscard} fit />}
      <Button label={saveLabel} type="submit" loading={isSaving} disabled={!isDirty || isSaving} fit />
    </div>
  );
}
