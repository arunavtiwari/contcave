"use client";

import FormField from "@/components/ui/FormField";
import RadioGroup from "@/components/ui/RadioGroup";
import { GST_SCHEME_QUESTION, type GstScheme, gstSchemeProblem } from "@/lib/payout/gstScheme";

const OPTIONS = [
    { value: "REGULAR", label: "No" },
    { value: "COMPOSITION", label: "Yes" },
] as const satisfies ReadonlyArray<{ value: GstScheme; label: string }>;

type GstSchemeFieldProps = {
    value?: GstScheme;
    onChange: (value: GstScheme) => void;
    /** Ask for a missing answer, once the form has been submitted. */
    showMissing: boolean;
    disabled?: boolean;
    variant?: "vertical" | "horizontal";
    labelWidth?: string;
};

/** Asked with every new GSTIN; "Yes" says at once why the studio can't be accepted. */
export default function GstSchemeField({ value, onChange, showMissing, disabled, variant, labelWidth }: GstSchemeFieldProps) {
    const error = value || showMissing ? gstSchemeProblem(value) : null;
    return (
        <FormField label={GST_SCHEME_QUESTION} required error={error ?? undefined} variant={variant} align="start" labelWidth={labelWidth}>
            <RadioGroup layout="cards" aria-label={GST_SCHEME_QUESTION} options={OPTIONS} value={value} onChange={onChange} disabled={disabled} />
        </FormField>
    );
}
