"use client";

import { useEffect, useState, useTransition } from "react";
import { FiAlertTriangle, FiRotateCw } from "react-icons/fi";
import { toast } from "sonner";

import { getOwnerSellerGstinsAction } from "@/app/actions/adminFinanceActions";
import { getOwnerAnnualReturnDatesAction, setOwnerAnnualReturnDateAction } from "@/app/actions/adminOwnerActions";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { FORM_LABEL_WIDTH, FormActions, FormSection } from "@/components/ui/FormSection";
import Input from "@/components/ui/Input";
import Skeleton from "@/components/ui/Skeleton";
import { getFinancialYear } from "@/lib/invoice/financialYear";

const YEARS_SHOWN = 4;
const LOAD_ERROR = "Annual return dates couldn't be loaded";

type Filing = { gstin: string; financialYear: string; filedAt: string | null };
type Dates = Record<string, string>;

const keyOf = (gstin: string, financialYear: string) => `${gstin}|${financialYear}`;

const toDates = (filings: Filing[]): Dates => Object.fromEntries(filings.map((filing) => [keyOf(filing.gstin, filing.financialYear), filing.filedAt ?? ""]));

/** The last completed financial years, newest first, plus any year a date was recorded for. */
function financialYears(recorded: string[]) {
    const current = Number(getFinancialYear(new Date()).slice(0, 4));
    const recent = Array.from({ length: YEARS_SHOWN }, (_, index) => {
        const start = current - 1 - index;
        return `${start}-${String(start + 1).slice(-2)}`;
    });
    return [...new Set([...recent, ...recorded])].sort().reverse();
}

/** Plan 15, correction 1: the date each GSTIN filed its annual return ends the credit-note window for that year's invoices. */
export default function AnnualReturnsForm({ ownerId }: { ownerId: string }) {
    const [gstins, setGstins] = useState<string[] | null>(null);
    const [saved, setSaved] = useState<Dates>({});
    const [dates, setDates] = useState<Dates>({});
    const [recordedYears, setRecordedYears] = useState<string[]>([]);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [isSaving, startSaving] = useTransition();

    useEffect(() => {
        let active = true;
        Promise.all([getOwnerSellerGstinsAction({ ownerId }), getOwnerAnnualReturnDatesAction({ ownerId })]).then(([gstinResult, datesResult]) => {
            if (!active) return;
            if (!gstinResult.success || !gstinResult.data || !datesResult.success || !datesResult.data) {
                setLoadError(gstinResult.error || datesResult.error || LOAD_ERROR);
                return;
            }
            const filings = datesResult.data;
            setGstins([...new Set([...gstinResult.data, ...filings.map((filing) => filing.gstin)])]);
            setRecordedYears(filings.map((filing) => filing.financialYear));
            setSaved(toDates(filings));
            setDates(toDates(filings));
        }).catch(() => {
            if (active) setLoadError(LOAD_ERROR);
        });
        return () => {
            active = false;
        };
    }, [ownerId, attempt]);

    if (loadError) {
        return (
            <EmptyState
                size="panel"
                icon={FiAlertTriangle}
                title={LOAD_ERROR}
                subtitle={loadError}
                action={(
                    <Button
                        label="Try again"
                        icon={FiRotateCw}
                        outline
                        fit
                        onClick={() => {
                            setLoadError(null);
                            setAttempt((value) => value + 1);
                        }}
                    />
                )}
            />
        );
    }

    if (!gstins) {
        return (
            <div className="flex flex-col gap-4" aria-busy="true">
                <Skeleton className="h-6 w-48 rounded-lg" />
                <Skeleton className="h-40 w-full rounded-xl" />
            </div>
        );
    }

    const years = financialYears(recordedYears);
    const changed = gstins.flatMap((gstin) => years.map((year) => keyOf(gstin, year))).filter((key) => (dates[key] ?? "") !== (saved[key] ?? ""));

    const save = (event: React.FormEvent) => {
        event.preventDefault();
        startSaving(async () => {
            let latest = saved;
            for (const key of changed) {
                const [gstin, financialYear] = key.split("|");
                const result = await setOwnerAnnualReturnDateAction({ ownerId, gstin, financialYear, filedAt: dates[key] || null });
                if (!result.success || !result.data) {
                    toast.error(result.error || `The ${financialYear} date for ${gstin} couldn't be saved`);
                    setSaved(latest);
                    return;
                }
                latest = toDates(result.data);
            }
            setSaved(latest);
            setDates(latest);
            toast.success("Annual return dates saved");
        });
    };

    return (
        <form onSubmit={save} className="flex flex-col gap-6">
            {gstins.map((gstin) => (
                <FormSection key={gstin} title={`GSTIN ${gstin}`} subtitle="When each year's GST annual return was filed. Credit notes for that year carry GST only until this date.">
                    {years.map((year) => (
                        <Input
                            key={year}
                            id={`annual-return-${gstin}-${year}`}
                            label={`Financial year ${year}`}
                            type="date"
                            variant="horizontal"
                            labelWidth={FORM_LABEL_WIDTH}
                            size="md"
                            value={dates[keyOf(gstin, year)] ?? ""}
                            onChange={(event) => setDates({ ...dates, [keyOf(gstin, year)]: event.target.value })}
                            disabled={isSaving}
                        />
                    ))}
                </FormSection>
            ))}
            <FormActions isDirty={changed.length > 0} isSaving={isSaving} onDiscard={() => setDates(saved)} />
        </form>
    );
}
