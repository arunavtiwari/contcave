"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { getTcsGstinsAction, saveTcsGstinsAction } from "@/app/actions/adminFinanceActions";
import Modal from "@/components/modals/Modal";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Skeleton from "@/components/ui/Skeleton";
import { tcsGstinErrors } from "@/lib/admin/tcsGstins";

type StateGstin = { stateCode: string; state: string; gstin: string };

/** ContCave's TCS GSTIN per state, used in the register's GSTR-8 and GSTR-1 table 14 sections. */
export default function TcsGstinsModal({ onClose }: { onClose: () => void }) {
    const [states, setStates] = useState<StateGstin[] | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [values, setValues] = useState<Record<string, string>>({});
    const [attempt, setAttempt] = useState(0);
    const [isPending, startTransition] = useTransition();

    useEffect(() => {
        let active = true;
        getTcsGstinsAction({}).then((res) => {
            if (!active) return;
            if (!res.success || !res.data) {
                setLoadError(res.error || "Couldn't load the TCS GSTINs");
                return;
            }
            setStates(res.data);
            setValues(Object.fromEntries(res.data.map((row) => [row.stateCode, row.gstin])));
        });
        return () => { active = false; };
    }, [attempt]);

    const retry = () => {
        setLoadError(null);
        setAttempt((value) => value + 1);
    };

    const errors = tcsGstinErrors(values);

    const save = () => startTransition(async () => {
        const res = await saveTcsGstinsAction({ gstins: values });
        if (!res.success) {
            toast.error(res.error || "Couldn't save the TCS GSTINs");
            return;
        }
        toast.success("TCS GSTINs saved");
        onClose();
    });

    const body = loadError ? (
        <div className="flex flex-col items-start gap-3">
            <p className="text-base text-foreground">{loadError}</p>
            <Button label="Try again" outline fit size="sm" onClick={retry} />
        </div>
    ) : !states ? (
        <div className="flex flex-col gap-3" aria-label="Loading TCS GSTINs">
            <Skeleton className="h-10 w-full rounded" />
            <Skeleton className="h-10 w-full rounded" />
        </div>
    ) : states.length === 0 ? (
        <p className="text-base text-foreground">No studio has a state yet.</p>
    ) : (
        <div className="flex flex-col gap-4">
            <p className="text-base text-foreground">One GSTIN per state where studios sell through ContCave. Leave a state blank until it is registered.</p>
            {states.map((row) => (
                <Input
                    key={row.stateCode}
                    id={`tcs-gstin-${row.stateCode}`}
                    label={row.state}
                    placeholder={`${row.stateCode}AAAAA0000A1Z5`}
                    autoComplete="off"
                    maxLength={15}
                    value={values[row.stateCode] ?? ""}
                    onChange={(event) => setValues({ ...values, [row.stateCode]: event.target.value.toUpperCase() })}
                    error={values[row.stateCode]?.length === 15 ? errors[row.stateCode] : undefined}
                    disabled={isPending}
                />
            ))}
        </div>
    );

    return (
        <Modal
            isOpen
            onCloseAction={onClose}
            title="ContCave TCS GSTINs"
            customWidth="md:w-[480px]"
            customHeight="h-fit max-h-[90vh]"
            body={body}
            actionLabel="Save"
            onSubmitAction={save}
            actionDisabled={!states || Object.keys(errors).length > 0}
            isLoading={isPending}
            disabled={isPending}
            secondaryActionLabel="Cancel"
            secondaryActionAction={onClose}
        />
    );
}
